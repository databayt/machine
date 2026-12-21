use std::{
    sync::{
        Mutex, OnceLock, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, SystemTime},
};

use tauri::{AppHandle, RESTART_EXIT_CODE, Runtime};
use tauri_plugin_updater::UpdaterExt;

use super::{
    last_error::{self, Stage},
    types::{UpdateInfo, UpdaterError},
};

/// The version installed in the background this run, waiting for a restart.
static STAGED: Mutex<Option<String>> = Mutex::new(None);

pub(super) fn is_staged(version: &str) -> bool {
    STAGED
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .as_deref()
        == Some(version)
}

/// The version staged this run.
pub(super) fn staged_version() -> Option<String> {
    STAGED.lock().unwrap_or_else(PoisonError::into_inner).clone()
}

/// How long an update may wait for the person to step away before Kun says so.
const STUCK_AFTER: Duration = Duration::from_hours(48);

/// When the first update of this run was staged. A newer one that replaces it does not start the wait again.
fn staged_since() -> SystemTime {
    static SINCE: OnceLock<SystemTime> = OnceLock::new();
    *SINCE.get_or_init(SystemTime::now)
}

/// Whether an update staged at `since` has waited too long: something left open holds it off.
#[must_use]
pub(super) fn waited_long(since: SystemTime, now: SystemTime) -> bool {
    now.duration_since(since).is_ok_and(|d| d >= STUCK_AFTER)
}

pub(super) fn is_stuck() -> bool {
    has_staged() && waited_long(staged_since(), SystemTime::now())
}

/// True once an update is staged this run (waiting for a restart).
pub(super) fn has_staged() -> bool {
    STAGED.lock().unwrap_or_else(PoisonError::into_inner).is_some()
}

/// One background pass: install a newer version unless it is already staged. Returns what was staged.
/// A failure is saved (`last_error`) with the version it was installing; a check that finds nothing
/// to do clears the saved failure.
pub(super) async fn stage<R: Runtime>(app: &AppHandle<R>) -> Result<Option<String>, UpdaterError> {
    let current = env!("CARGO_PKG_VERSION");
    let updater = app
        .updater()
        .map_err(|e| UpdaterError::Check(e.to_string()))
        .map_err(|e| fail(current, Stage::Download, e))?;
    let Some(update) = updater
        .check()
        .await
        .map_err(|e| UpdaterError::Check(e.to_string()))
        .map_err(|e| fail(current, Stage::Download, e))?
    else {
        last_error::clear();
        super::status::note(None);
        return Ok(None);
    };
    if is_staged(&update.version) {
        return Ok(None);
    }
    super::status::note(Some(UpdateInfo {
        staged: false,
        version: update.version.clone(),
        current: update.current_version.clone(),
        notes: update.body.clone(),
    }));
    // A newer version can arrive while an older one waits: no relaunch while its files are being replaced.
    let _busy = super::busy();
    let version = update.version.clone();
    #[cfg(windows)]
    keep(update).await.map_err(|e| fail(&version, Stage::Download, e))?;
    #[cfg(not(windows))]
    {
        update
            .download_and_install(|_, _| {}, || {})
            .await
            .map_err(|e| UpdaterError::Install(e.to_string()))
            .map_err(|e| fail(&version, Stage::Install, e))?;
        *STAGED.lock().unwrap_or_else(PoisonError::into_inner) = Some(version.clone());
    }
    last_error::clear_staged(&version);
    staged_since();
    Ok(Some(version))
}

/// Saves the failure and hands the error back, for `map_err`.
pub(super) fn fail(version: &str, stage: Stage, e: UpdaterError) -> UpdaterError {
    last_error::record(version, stage, &e.to_string());
    e
}

/// What the quit hook does with a ready update.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum QuitInstall {
    /// Nothing is ready: just exit.
    Skip,
    /// The person quit: install silently and stay closed.
    Silent,
    /// The person clicked "Install and restart" (or the app restarts anyway): install and reopen.
    Reopen,
}

/// Decides the install at exit. Only a ready update installs, and only a restart reopens the app.
#[must_use]
#[cfg_attr(not(windows), allow(dead_code))]
pub const fn at_quit(ready: bool, restarting: bool) -> QuitInstall {
    match (ready, restarting) {
        (false, _) => QuitInstall::Skip,
        (true, false) => QuitInstall::Silent,
        (true, true) => QuitInstall::Reopen,
    }
}

/// True once the person (or the OS) asked for a restart: that exit reopens the app.
static RESTARTING: AtomicBool = AtomicBool::new(false);

/// The update downloaded and verified this run, kept for the quit hook (Windows only).
#[cfg(windows)]
struct Ready {
    update: tauri_plugin_updater::Update,
    bytes: Vec<u8>,
}

#[cfg(windows)]
static READY: Mutex<Option<Ready>> = Mutex::new(None);

#[cfg(windows)]
fn ready_version() -> Option<String> {
    READY
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .as_ref()
        .map(|r| r.update.version.clone())
}

/// Downloads (the plugin verifies the signature) and keeps the update ready for the exit hook.
#[cfg(windows)]
pub(super) async fn keep(update: tauri_plugin_updater::Update) -> Result<(), UpdaterError> {
    if ready_version().as_deref() == Some(update.version.as_str()) {
        return Ok(());
    }
    let bytes = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|e| UpdaterError::Install(e.to_string()))?;
    super::staged_file::write(&update.version, false);
    *STAGED.lock().unwrap_or_else(PoisonError::into_inner) = Some(update.version.clone());
    *READY.lock().unwrap_or_else(PoisonError::into_inner) = Some(Ready { update, bytes });
    Ok(())
}

/// Runs the ready install. The plugin exits the process once the installer has started, so this
/// returns only when it could not start: then the exit goes on and the update is offered next launch.
#[cfg(windows)]
fn install_ready() {
    let Some(ready) = READY.lock().unwrap_or_else(PoisonError::into_inner).take() else {
        return;
    };
    *STAGED.lock().unwrap_or_else(PoisonError::into_inner) = None;
    let reopen = match at_quit(true, RESTARTING.load(Ordering::SeqCst)) {
        QuitInstall::Skip => return,
        QuitInstall::Silent => false,
        QuitInstall::Reopen => true,
    };
    // Written before the installer starts: if the process ends there, the next launch sees "attempted".
    super::staged_file::write(&ready.update.version, true);
    // `restart_after_install` takes the update by value: keep the version for the error record.
    let version = ready.update.version.clone();
    if let Err(e) = ready
        .update
        .restart_after_install(reopen)
        .install(&ready.bytes)
    {
        tracing::warn!("update install at exit: {e}");
        last_error::record(&version, Stage::Install, &e.to_string());
    }
}

/// Feeds the app's run events to the updater. `lib.rs` calls it from the run callback, which Tauri runs
/// after every plugin's own exit hook, so the installer (which ends the process) never skips one.
pub fn on_run_event<R: Runtime>(app: &AppHandle<R>, event: &tauri::RunEvent) {
    super::idle::on_event(app, event);
    match event {
        tauri::RunEvent::ExitRequested { code, .. } if *code == Some(RESTART_EXIT_CODE) => {
            RESTARTING.store(true, Ordering::SeqCst);
        }
        #[cfg(windows)]
        tauri::RunEvent::Exit => install_ready(),
        _ => {}
    }
}
