use std::sync::{
    Mutex, PoisonError,
    atomic::{AtomicBool, Ordering},
};

use tauri::{AppHandle, RESTART_EXIT_CODE, Runtime};
use tauri_plugin_updater::UpdaterExt;

use super::types::UpdaterError;

/// The version installed in the background this run, waiting for a restart.
static STAGED: Mutex<Option<String>> = Mutex::new(None);

pub(super) fn is_staged(version: &str) -> bool {
    STAGED
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .as_deref()
        == Some(version)
}

/// True once an update is staged this run (waiting for a restart).
pub(super) fn has_staged() -> bool {
    STAGED.lock().unwrap_or_else(PoisonError::into_inner).is_some()
}

/// One background pass: install a newer version unless it is already staged. Returns what was staged.
pub(super) async fn stage<R: Runtime>(app: &AppHandle<R>) -> Result<Option<String>, UpdaterError> {
    let updater = app
        .updater()
        .map_err(|e| UpdaterError::Check(e.to_string()))?;
    let Some(update) = updater
        .check()
        .await
        .map_err(|e| UpdaterError::Check(e.to_string()))?
    else {
        return Ok(None);
    };
    if is_staged(&update.version) {
        return Ok(None);
    }
    #[cfg(windows)]
    {
        let version = update.version.clone();
        keep(update).await?;
        Ok(Some(version))
    }
    #[cfg(not(windows))]
    {
        update
            .download_and_install(|_, _| {}, || {})
            .await
            .map_err(|e| UpdaterError::Install(e.to_string()))?;
        *STAGED.lock().unwrap_or_else(PoisonError::into_inner) = Some(update.version.clone());
        Ok(Some(update.version))
    }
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
    if let Err(e) = ready
        .update
        .restart_after_install(reopen)
        .install(&ready.bytes)
    {
        tracing::warn!("update install at exit: {e}");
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
