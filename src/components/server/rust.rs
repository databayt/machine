//! server — "Server mode" in Settings: this computer works as a quiet server. The screen goes dark after a chosen
//! time, the machine stays awake and keeps working. kun ships one script per OS that does the work behind the
//! system's own password prompt and can put everything back; this feature only runs it.
//!
//! Safety, in one place: no shell anywhere (argv only); the only text the page can influence is a whole number
//! that is one of 5, 10, 15, 30 and one fixed flag; kun's folder is refused when its path holds a character the
//! macOS script cannot carry safely (it re-runs itself as root with its own path inside a string).
//! An unknown or failed answer always falls to the safe side: not applied, runner off.

use std::{
    future::Future,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{
        Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use serde::Serialize;
use serde_json::Value;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use tokio::process::Command;
use ts_rs::TS;

use crate::settings::{self, SERVER_MINUTES, ServerSettings};

/// Reading the state is quick; a script that takes longer than this is stuck.
pub const STATUS_TIMEOUT: Duration = Duration::from_secs(15);
/// The person is typing a password in the system's own dialog: give them time, never under 5 minutes.
pub const CHANGE_TIMEOUT: Duration = Duration::from_mins(10);
/// Switching the task runner needs no password.
pub const RUNNER_TIMEOUT: Duration = Duration::from_mins(1);

/// The runner's script, relative to kun's checkout.
const RUNNER_SCRIPT: &str = ".claude/scripts/dispatch/install.mjs";

#[derive(Debug, thiserror::Error)]
pub enum ServerError {
    #[error("the time must be 5, 10, 15 or 30 minutes")]
    BadMinutes,
    #[error("kun's folder has a quote, backslash, dollar or backtick in its path; move it to a plain path first")]
    UnsafePath,
    #[error("could not find kun's folder: {0}")]
    NoKun(String),
    #[error("this kun has no server-mode script for this computer; update the kun checkout")]
    NoScript,
    #[error("the task runner needs a newer kun; update the kun checkout")]
    NoRunnerVerbs,
    #[error("another server-mode change is still running")]
    Busy,
    #[error("{0}")]
    Run(String),
    #[error("{0}")]
    Settings(String),
}

impl Serialize for ServerError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

impl From<settings::SettingsError> for ServerError {
    fn from(e: settings::SettingsError) -> Self {
        Self::Settings(e.to_string())
    }
}

// ---------------------------------------------------------------- the answers the page gets

/// The display time per power source, in minutes (null = unknown or not applicable).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "server/types.ts")]
pub struct DisplayMinutes {
    pub mains: Option<u32>,
    pub battery: Option<u32>,
}

/// What an apply would use now (the saved choice).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "server/types.ts")]
pub struct Wants {
    pub minutes: u32,
    pub message: bool,
}

/// One machine's server-mode state, read from the script's `status --json`. Anything unknown reads as the safe side.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "server/types.ts", rename_all = "camelCase")]
// The flags are the script's own contract (kun's status JSON); a state machine would hide them from the page.
#[allow(clippy::struct_excessive_bools)]
pub struct ServerStatus {
    pub os: String,
    /// False when this computer has no script, the script failed, or it says it cannot do this here.
    pub supported: bool,
    /// Server mode is set on this machine.
    pub applied: bool,
    pub display_minutes: DisplayMinutes,
    pub lock_message: bool,
    /// Whatever keeps the machine awake is armed.
    pub presence: bool,
    /// The machine's own before-state is saved, so an undo is exact.
    pub saved_before: bool,
    /// Power source in the script's words ("Battery Power", "AC Power").
    pub power: String,
    pub percent: Option<u32>,
    pub wants: Wants,
    /// Whether this system can set a lock-screen note. A script that does not say reads as yes.
    pub can_message: bool,
    /// One readable line when the state could not be read.
    pub error: Option<String>,
}

impl ServerStatus {
    /// The safe answer: nothing is claimed about this machine.
    #[must_use]
    pub fn unsupported(os: &str, error: Option<String>) -> Self {
        Self {
            os: os.to_owned(),
            supported: false,
            applied: false,
            display_minutes: DisplayMinutes::default(),
            lock_message: false,
            presence: false,
            saved_before: false,
            power: String::new(),
            percent: None,
            wants: Wants { minutes: 10, message: false },
            can_message: false,
            error,
        }
    }
}

/// The task runner's switch: kun's `dispatch/install.mjs status --json`. Unknown reads as off and unavailable.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "server/types.ts", rename_all = "camelCase")]
#[allow(clippy::struct_excessive_bools)]
pub struct RunnerStatus {
    /// This kun has the status, install and uninstall verbs and answered. False for an older kun.
    pub available: bool,
    pub supported: bool,
    pub installed: bool,
    pub loaded: bool,
    pub label: Option<String>,
    pub interval: Option<u32>,
    pub error: Option<String>,
}

impl RunnerStatus {
    #[must_use]
    pub fn unavailable(error: Option<String>) -> Self {
        Self { available: false, supported: false, installed: false, loaded: false, label: None, interval: None, error }
    }
}

// ---------------------------------------------------------------- pure: which script, which argv

/// The program a script runs under; the real runner finds it, tests only compare it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Program {
    Bash,
    PowerShell,
    Node,
}

/// A path is safe to hand to a script when it has no quote, dollar, backtick or control character, and no
/// backslash unless it is a Windows path (where it is the separator). The macOS script runs itself again as
/// root with its own path inside a string, so anything that could end that string is refused up front.
#[must_use]
pub fn kun_path_is_safe(os: &str, kun: &str) -> bool {
    let bad = |c: char| matches!(c, '\'' | '"' | '$' | '`') || c.is_control() || (c == '\\' && os != "windows");
    !kun.is_empty() && !kun.chars().any(bad)
}

/// The program and the leading arguments that run kun's server-mode script for this OS; the verb goes after.
/// Unknown OS = None. The path is built as text so the answer does not depend on the host that asks.
#[must_use]
pub fn script_for(os: &str, kun: &Path) -> Option<(Program, Vec<String>)> {
    let root = kun.to_str()?.trim_end_matches(['/', '\\']);
    match os {
        "macos" => Some((Program::Bash, vec![format!("{root}/.claude/scripts/keepawake-admin.sh")])),
        "linux" => Some((Program::Bash, vec![format!("{root}/.claude/scripts/server-mode-linux.sh")])),
        "windows" => Some((
            Program::PowerShell,
            ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"]
                .into_iter()
                .map(str::to_owned)
                .chain([format!("{root}\\.claude\\scripts\\server-mode.ps1")])
                .collect(),
        )),
        _ => None,
    }
}

/// One process to run.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Call {
    pub program: Program,
    pub args: Vec<String>,
    pub timeout: Duration,
}

/// What a process answered. A timeout or a start failure is the runner's `Err`, not a code.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RunOut {
    pub code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
}

/// Runs one call. The real one spawns a process; tests use a recording fake.
pub trait Runner: Send + Sync {
    /// # Errors
    /// One readable line: the program is missing, it could not start, or it timed out.
    fn run(&self, call: &Call) -> impl Future<Output = Result<RunOut, String>> + Send;
}

/// The server-mode script's call for one verb. Refuses before anything runs when the path is unsafe or the script is missing.
fn script_call(os: &str, kun: &Path, verb: &[String], timeout: Duration) -> Result<Call, ServerError> {
    let text = kun.to_str().ok_or(ServerError::UnsafePath)?;
    if !kun_path_is_safe(os, text) {
        return Err(ServerError::UnsafePath);
    }
    let (program, mut args) = script_for(os, kun).ok_or(ServerError::NoScript)?;
    let script = args.last().map(PathBuf::from).ok_or(ServerError::NoScript)?;
    if !script.is_file() {
        return Err(ServerError::NoScript);
    }
    args.extend(verb.iter().cloned());
    Ok(Call { program, args, timeout })
}

fn strings(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|p| (*p).to_owned()).collect()
}

/// `apply --minutes N` plus `--message` only when the note is wanted. N is a validated number: the only text the page influences.
#[must_use]
pub fn apply_verb(minutes: u32, message: bool) -> Vec<String> {
    let mut verb = strings(&["apply", "--minutes"]);
    verb.push(minutes.to_string());
    if message {
        verb.push("--message".to_owned());
    }
    verb
}

/// The last non-empty line of a failed run, trimmed to something a person can read.
#[must_use]
pub fn last_line(out: &RunOut) -> String {
    let pick = |text: &str| text.lines().rev().map(str::trim).find(|l| !l.is_empty()).map(str::to_owned);
    pick(&out.stderr)
        .or_else(|| pick(&out.stdout))
        .unwrap_or_else(|| "it failed without a message".to_owned())
        .chars()
        .take(200)
        .collect()
}

// ---------------------------------------------------------------- pure: reading the answers

/// The last line of the output that is a JSON object (anything printed before it is noise).
fn json_object(out: &str) -> Option<Value> {
    out.lines()
        .rev()
        .map(str::trim)
        .filter(|l| l.starts_with('{'))
        .find_map(|l| serde_json::from_str::<Value>(l).ok().filter(Value::is_object))
        .or_else(|| serde_json::from_str::<Value>(out.trim()).ok().filter(Value::is_object))
}

fn whole(v: &Value) -> Option<u32> {
    v.as_u64().and_then(|n| u32::try_from(n).ok())
}

/// Reads `status --json` leniently: unknown keys are ignored, a wrong type reads as the safe value.
#[must_use]
pub fn parse_status(os: &str, out: &str) -> ServerStatus {
    let Some(v) = json_object(out) else {
        return ServerStatus::unsupported(os, Some("the status answer could not be read".to_owned()));
    };
    let flag = |key: &str| v.get(key).and_then(Value::as_bool).unwrap_or(false);
    let supported = flag("supported");
    let minutes = |key: &str| v.get("display_minutes").and_then(|d| d.get(key)).and_then(whole);
    let wants = v.get("wants");
    ServerStatus {
        os: v.get("os").and_then(Value::as_str).map_or_else(|| os.to_owned(), str::to_owned),
        supported,
        // Not supported means nothing is claimed as applied.
        applied: supported && flag("applied"),
        display_minutes: DisplayMinutes { mains: minutes("mains"), battery: minutes("battery") },
        lock_message: flag("lock_message"),
        presence: flag("presence"),
        saved_before: flag("saved_before"),
        power: v.get("power").and_then(Value::as_str).unwrap_or_default().to_owned(),
        percent: v.get("percent").and_then(whole),
        wants: Wants {
            minutes: wants.and_then(|w| w.get("minutes")).and_then(whole).filter(|m| SERVER_MINUTES.contains(m)).unwrap_or(10),
            message: wants.and_then(|w| w.get("message")).and_then(Value::as_bool).unwrap_or(false),
        },
        // A script that does not say whether it can set a note is taken to be able to.
        can_message: v.get("can_message").and_then(Value::as_bool).unwrap_or(true),
        error: None,
    }
}

/// Reads the runner's `status --json`. Not an object with boolean installed and loaded = unavailable.
#[must_use]
pub fn parse_runner(out: &str) -> RunnerStatus {
    let Some(v) = json_object(out) else {
        return RunnerStatus::unavailable(None);
    };
    let (Some(installed), Some(loaded)) = (v.get("installed").and_then(Value::as_bool), v.get("loaded").and_then(Value::as_bool)) else {
        return RunnerStatus::unavailable(None);
    };
    RunnerStatus {
        available: true,
        supported: v.get("supported").and_then(Value::as_bool).unwrap_or(false),
        installed,
        loaded,
        label: v.get("label").and_then(Value::as_str).map(str::to_owned),
        interval: v.get("interval").and_then(whole),
        error: None,
    }
}

/// An older kun's `install.mjs` knows no `status` or `uninstall` and, given any other word, just writes
/// the launch file. So the source is read first and nothing is run unless it names both verbs.
#[must_use]
pub fn runner_source_has_verbs(source: &str) -> bool {
    source.contains("uninstall") && source.contains("status")
}

// ---------------------------------------------------------------- the real runner

/// Runs programs with no shell, found on the GUI-safe search dirs (a Finder-launched app has a bare PATH).
pub struct SystemRunner {
    pub cwd: PathBuf,
}

fn resolve_program(program: Program, dirs: &[PathBuf]) -> Result<PathBuf, String> {
    match program {
        Program::Bash => crate::terminal::bash_program().ok_or_else(|| "Git for Windows (Git Bash) is not installed".to_owned()),
        Program::Node => crate::driver::find_binary("node", dirs).ok_or_else(|| "Node.js is not installed".to_owned()),
        Program::PowerShell => {
            // powershell.exe sits in a fixed system folder; fall back to the name when SystemRoot is not set.
            let fixed = std::env::var_os("SystemRoot")
                .map(|root| PathBuf::from(root).join("System32/WindowsPowerShell/v1.0/powershell.exe"))
                .filter(|p| p.is_file());
            Ok(fixed.unwrap_or_else(|| PathBuf::from("powershell.exe")))
        }
    }
}

impl Runner for SystemRunner {
    fn run(&self, call: &Call) -> impl Future<Output = Result<RunOut, String>> + Send {
        let call = call.clone();
        let work_dir = self.cwd.clone();
        async move {
            let dirs = crate::driver::search_dirs();
            let program = resolve_program(call.program, &dirs)?;
            let mut cmd = crate::quiet::hidden(Command::new(program));
            cmd.args(&call.args)
                .current_dir(&work_dir)
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .kill_on_drop(true);
            if let Ok(path) = std::env::join_paths(&dirs) {
                cmd.env("PATH", path);
            }
            #[cfg(windows)]
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
            let out = tokio::time::timeout(call.timeout, cmd.output())
                .await
                .map_err(|_| format!("the script took more than {} s", call.timeout.as_secs()))?
                .map_err(|e| format!("could not run the script: {e}"))?;
            Ok(RunOut {
                code: out.status.code(),
                stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
                stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
            })
        }
    }
}

// ---------------------------------------------------------------- the actions (runner and folders injected)

/// Reads the state. Any failure is `supported: false` with one readable line, never an error.
pub async fn status_with<R: Runner>(runner: &R, os: &str, kun: &Path) -> ServerStatus {
    let call = match script_call(os, kun, &strings(&["status", "--json"]), STATUS_TIMEOUT) {
        Ok(c) => c,
        // No script for this OS is "not supported", not a failure worth a red line.
        Err(ServerError::NoScript) => return ServerStatus::unsupported(os, None),
        Err(e) => return ServerStatus::unsupported(os, Some(e.to_string())),
    };
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => parse_status(os, &out.stdout),
        Ok(out) => ServerStatus::unsupported(os, Some(last_line(&out))),
        Err(e) => ServerStatus::unsupported(os, Some(e)),
    }
}

/// Serializes the read-modify-write of the settings file among this feature's own commands.
static SETTINGS_LOCK: Mutex<()> = Mutex::new(());

fn update_server(dir: &Path, change: impl FnOnce(&mut ServerSettings)) -> Result<ServerSettings, ServerError> {
    let _held = SETTINGS_LOCK.lock().unwrap_or_else(PoisonError::into_inner);
    let mut all = settings::load_in(dir)?;
    change(&mut all.server);
    Ok(settings::save_in(dir, all)?.server)
}

fn check_minutes(minutes: u32) -> Result<(), ServerError> {
    if SERVER_MINUTES.contains(&minutes) { Ok(()) } else { Err(ServerError::BadMinutes) }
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

fn runner_call(kun: &Path, verb: &[&str], timeout: Duration) -> Result<Call, ServerError> {
    let text = kun.to_str().ok_or(ServerError::UnsafePath)?;
    if !kun_path_is_safe(std::env::consts::OS, text) {
        return Err(ServerError::UnsafePath);
    }
    let script = kun.join(RUNNER_SCRIPT);
    let source = std::fs::read_to_string(&script).map_err(|_| ServerError::NoRunnerVerbs)?;
    if !runner_source_has_verbs(&source) {
        return Err(ServerError::NoRunnerVerbs);
    }
    let mut args = vec![script.display().to_string()];
    args.extend(strings(verb));
    Ok(Call { program: Program::Node, args, timeout })
}

/// The runner's state. An older kun, a failure or garbage all read as unavailable and off.
pub async fn runner_status_with<R: Runner>(runner: &R, kun: &Path) -> RunnerStatus {
    let call = match runner_call(kun, &["status", "--json"], STATUS_TIMEOUT) {
        Ok(c) => c,
        Err(ServerError::NoRunnerVerbs) => return RunnerStatus::unavailable(None),
        Err(e) => return RunnerStatus::unavailable(Some(e.to_string())),
    };
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => parse_runner(&out.stdout),
        Ok(out) => RunnerStatus::unavailable(Some(last_line(&out))),
        Err(e) => RunnerStatus::unavailable(Some(e)),
    }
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

// ---------------------------------------------------------------- commands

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

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("server")
        .invoke_handler(tauri::generate_handler![server_status, server_choose, server_apply, server_rollback, runner_status, runner_set])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
