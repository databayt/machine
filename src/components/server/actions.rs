use std::{
    path::{Path, PathBuf},
    sync::{
        Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
};

use tauri::{Runtime, ipc::Invoke};

use super::{
    calls::{apply_verb, last_line, runner_call, script_call, strings},
    config::{CHANGE_TIMEOUT, RUNNER_TIMEOUT},
    queries::{runner_status_with, status_with},
    run::SystemRunner,
    types::{Runner, RunnerStatus, ServerError, ServerStatus},
    validation::check_minutes,
};
use crate::settings::{self, ServerSettings};

/// Serializes the read-modify-write of the settings file among this feature's own commands.
static SETTINGS_LOCK: Mutex<()> = Mutex::new(());

fn update_server(dir: &Path, change: impl FnOnce(&mut ServerSettings)) -> Result<ServerSettings, ServerError> {
    let _held = SETTINGS_LOCK.lock().unwrap_or_else(PoisonError::into_inner);
    let mut all = settings::load_in(dir)?;
    change(&mut all.server);
    Ok(settings::save_in(dir, all)?.server)
}

/// Saves the choice (time and note) without touching the machine. Used while server mode is off.
///
/// # Errors
/// A time that is not one of the four, or the settings file.
pub fn choose_with(dir: &Path, minutes: u32, message: bool) -> Result<ServerSettings, ServerError> {
    check_minutes(minutes)?;
    update_server(dir, |s| {
        s.minutes = minutes;
        s.message = message;
    })
}

/// Saves the choice with `enabled` on, runs `apply`, and puts the saved choice back when it fails or is cancelled.
///
/// # Errors
/// The time is refused, the path is unsafe, the script is missing, or the script's last line when it fails.
pub async fn apply_with<R: Runner>(runner: &R, os: &str, kun: &Path, dir: &Path, minutes: u32, message: bool) -> Result<ServerStatus, ServerError> {
    check_minutes(minutes)?;
    let call = script_call(os, kun, &apply_verb(minutes, message), CHANGE_TIMEOUT)?;
    let prior = settings::load_in(dir)?.server;
    // The script reads the choice from the settings file, so the file must say it before the script runs.
    update_server(dir, |s| {
        s.enabled = true;
        s.minutes = minutes;
        s.message = message;
    })?;
    let failure = match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => return Ok(status_with(runner, os, kun).await),
        Ok(out) => last_line(&out),
        Err(e) => e,
    };
    // Failed or cancelled: the saved choice goes back to what it was, so the page and the machine agree.
    let _ = update_server(dir, |s| {
        s.enabled = prior.enabled;
        s.minutes = prior.minutes;
        s.message = prior.message;
    });
    Err(ServerError::Run(failure))
}

/// `rollback`: puts back what this machine had before the first apply; then `enabled` goes off.
///
/// # Errors
/// The path is unsafe, the script is missing, or the script's last line when it fails.
pub async fn rollback_with<R: Runner>(runner: &R, os: &str, kun: &Path, dir: &Path) -> Result<ServerStatus, ServerError> {
    let call = script_call(os, kun, &strings(&["rollback"]), CHANGE_TIMEOUT)?;
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => {}
        Ok(out) => return Err(ServerError::Run(last_line(&out))),
        Err(e) => return Err(ServerError::Run(e)),
    }
    update_server(dir, |s| s.enabled = false)?;
    Ok(status_with(runner, os, kun).await)
}

/// Switches the task runner on (`install --load`) or off (`uninstall`) and remembers the choice. Never called by apply.
///
/// # Errors
/// An older kun, an unsafe path, or the script's last line when it fails.
pub async fn runner_set_with<R: Runner>(runner: &R, kun: &Path, dir: &Path, on: bool) -> Result<RunnerStatus, ServerError> {
    let verb: &[&str] = if on { &["install", "--load"] } else { &["uninstall"] };
    let call = runner_call(kun, verb, RUNNER_TIMEOUT)?;
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => {}
        Ok(out) => return Err(ServerError::Run(last_line(&out))),
        Err(e) => return Err(ServerError::Run(e)),
    }
    update_server(dir, |s| s.take_tasks = on)?;
    Ok(runner_status_with(runner, kun).await)
}

/// One change at a time: a second password prompt on top of the first would confuse everyone.
static BUSY: AtomicBool = AtomicBool::new(false);

struct BusyGuard;

impl BusyGuard {
    fn take() -> Result<Self, ServerError> {
        BUSY.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .map(|_| Self)
            .map_err(|_| ServerError::Busy)
    }
}

impl Drop for BusyGuard {
    fn drop(&mut self) {
        BUSY.store(false, Ordering::Release);
    }
}

fn kun() -> Result<PathBuf, ServerError> {
    crate::pack::kun_dir().map_err(|e| ServerError::NoKun(e.to_string()))
}

fn machine_dir() -> Result<PathBuf, ServerError> {
    Ok(settings::machine_dir()?)
}

/// `server_status` — this computer's state; any failure is `supported: false` with a line.
#[tauri::command]
async fn server_status() -> ServerStatus {
    let os = std::env::consts::OS;
    match kun() {
        Ok(k) => status_with(&SystemRunner { cwd: k.clone() }, os, &k).await,
        Err(e) => ServerStatus::unsupported(os, Some(e.to_string())),
    }
}

/// `server_choose` — remember the time and the note while server mode is off.
#[tauri::command(async)]
fn server_choose(minutes: u32, message: bool) -> Result<ServerSettings, ServerError> {
    choose_with(&machine_dir()?, minutes, message)
}

/// `server_apply` — save the choice, then run the script (the system asks for the password).
#[tauri::command]
async fn server_apply(minutes: u32, message: bool) -> Result<ServerStatus, ServerError> {
    let _one = BusyGuard::take()?;
    let k = kun()?;
    apply_with(&SystemRunner { cwd: k.clone() }, std::env::consts::OS, &k, &machine_dir()?, minutes, message).await
}

/// `server_rollback` — put the machine back; `enabled` goes off only after the script succeeds.
#[tauri::command]
async fn server_rollback() -> Result<ServerStatus, ServerError> {
    let _one = BusyGuard::take()?;
    let k = kun()?;
    rollback_with(&SystemRunner { cwd: k.clone() }, std::env::consts::OS, &k, &machine_dir()?).await
}

/// `runner_status` — whether the task runner is on; unknown reads as off.
#[tauri::command]
async fn runner_status() -> RunnerStatus {
    match kun() {
        Ok(k) => runner_status_with(&SystemRunner { cwd: k.clone() }, &k).await,
        Err(e) => RunnerStatus::unavailable(Some(e.to_string())),
    }
}

/// `runner_set` — switch the task runner on or off. Always its own choice.
#[tauri::command]
async fn runner_set(on: bool) -> Result<RunnerStatus, ServerError> {
    let _one = BusyGuard::take()?;
    let k = kun()?;
    runner_set_with(&SystemRunner { cwd: k.clone() }, &k, &machine_dir()?, on).await
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![server_status, server_choose, server_apply, server_rollback, runner_status, runner_set]
}
