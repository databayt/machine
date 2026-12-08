//! update — Machine updates itself from GitHub releases.
//!
//! The endpoint (`latest.json` of the newest release) and the minisign public key live in
//! `tauri.conf.json`; the private key signs releases in CI and never enters the repo.
//!
//! On macOS and Linux a new version installs itself in the background (a minute after launch, then
//! every 6 hours): the bundle on disk is replaced and the running app keeps going, so the next launch
//! is the new version, and "For you" offers a restart meanwhile. On Windows the installer replaces a
//! running app by closing it, so there the background pass only downloads and verifies the update and
//! keeps it in memory; it installs silently when the person quits (no reopen), or at once on their click
//! (with reopen). Nothing interrupts work. Teammates who never opened the update link stayed on old
//! builds for days (databayt/machine#31).

use std::{
    sync::{
        Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, RESTART_EXIT_CODE, Runtime,
    plugin::{Builder, TauriPlugin},
};
use tauri_plugin_updater::UpdaterExt;
use ts_rs::TS;

/// A newer version that is ready to install.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "update/types.ts")]
pub struct UpdateInfo {
    /// True when this version is already installed on disk (macOS, Linux) or downloaded and verified
    /// (Windows, installs when the app quits) and only a restart or a quit is missing.
    pub staged: bool,
    pub version: String,
    pub current: String,
    pub notes: Option<String>,
}

#[derive(Debug, thiserror::Error)]
pub enum UpdaterError {
    #[error("update check failed: {0}")]
    Check(String),
    #[error("no update to install; check again first")]
    Nothing,
    #[error("install failed: {0}")]
    Install(String),
}

impl Serialize for UpdaterError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// The last good `update_check` answer: 10 minutes in memory, and on disk keyed by the running version
/// (a snapshot from before an update never offers the version just installed). A launch answers from
/// the snapshot at once and re-checks behind it, emitting `update://fresh` (an `Option<UpdateInfo>`,
/// null when none) if the answer changed. A failed check is never kept; `update_install` ignores it.
static CHECKED: crate::ttl::swr::Swr<String, Option<UpdateInfo>> =
    crate::ttl::swr::Swr::new("update_check", CHECK_TTL);

const CHECK_TTL: Duration = Duration::from_mins(10);

/// `staged` can change after the check (the background pass installs it): read it fresh.
fn with_staged(answer: Option<UpdateInfo>) -> Option<UpdateInfo> {
    answer.map(|u| UpdateInfo {
        staged: is_staged(&u.version),
        ..u
    })
}

async fn check_now<R: Runtime>(app: &AppHandle<R>) -> Result<Option<UpdateInfo>, UpdaterError> {
    let updater = app
        .updater()
        .map_err(|e| UpdaterError::Check(e.to_string()))?;
    let found = updater
        .check()
        .await
        .map_err(|e| UpdaterError::Check(e.to_string()))?;
    Ok(found.map(|u| UpdateInfo {
        staged: is_staged(&u.version),
        version: u.version,
        current: u.current_version,
        notes: u.body,
    }))
}

/// `update_check` — the newer version, or nothing when this one is current.
#[tauri::command]
async fn update_check<R: Runtime>(app: AppHandle<R>) -> Result<Option<UpdateInfo>, UpdaterError> {
    let key = env!("CARGO_PKG_VERSION").to_owned();
    let emitter = app.clone();
    let (answer, _) = CHECKED
        .get(
            &key,
            false,
            move |_| {
                let app = app.clone();
                async move { check_now(&app).await }
            },
            move |fresh| {
                let _ = emitter.emit("update://fresh", with_staged(fresh.clone()));
            },
        )
        .await?;
    Ok(with_staged(answer))
}

/// `update_install` — downloads, verifies the signature, installs and restarts. Called only after
/// the person confirms.
#[tauri::command]
async fn update_install<R: Runtime>(app: AppHandle<R>) -> Result<(), UpdaterError> {
    let updater = app
        .updater()
        .map_err(|e| UpdaterError::Install(e.to_string()))?;
    let update = updater
        .check()
        .await
        .map_err(|e| UpdaterError::Check(e.to_string()))?
        .ok_or(UpdaterError::Nothing)?;
    #[cfg(windows)]
    {
        // The installer ends this process, so it runs from the exit event (every exit hook first).
        keep(update).await?;
        app.restart()
    }
    #[cfg(not(windows))]
    {
        update
            .download_and_install(|_, _| {}, || {})
            .await
            .map_err(|e| UpdaterError::Install(e.to_string()))?;
        app.restart()
    }
}

/// The version installed in the background this run, waiting for a restart.
static STAGED: Mutex<Option<String>> = Mutex::new(None);

fn is_staged(version: &str) -> bool {
    STAGED
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .as_deref()
        == Some(version)
}

/// One background pass: install a newer version unless it is already staged. Returns what was staged.
async fn stage<R: Runtime>(app: &AppHandle<R>) -> Result<Option<String>, UpdaterError> {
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
async fn keep(update: tauri_plugin_updater::Update) -> Result<(), UpdaterError> {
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
pub fn on_run_event<R: Runtime>(_app: &AppHandle<R>, event: &tauri::RunEvent) {
    match event {
        tauri::RunEvent::ExitRequested { code, .. } if *code == Some(RESTART_EXIT_CODE) => {
            RESTARTING.store(true, Ordering::SeqCst);
        }
        #[cfg(windows)]
        tauri::RunEvent::Exit => install_ready(),
        _ => {}
    }
}

/// `update_restart` — restarts into the version staged (on Windows the exit hook installs it and reopens).
/// A sync command runs on the main thread, where `restart()` relaunches at once and sends no exit event:
/// the hook would never run and the old version would come back. `request_restart()` always sends it.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
fn update_restart<R: Runtime>(app: AppHandle<R>) {
    app.request_restart();
}

const FIRST_PASS: Duration = Duration::from_mins(1);
const EVERY: Duration = Duration::from_hours(6);

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("update")
        .invoke_handler(tauri::generate_handler![
            update_check,
            update_install,
            update_restart
        ])
        .setup(|app, _| {
            // Debug builds (tauri dev) never replace themselves with a release bundle.
            if !cfg!(debug_assertions) {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(FIRST_PASS).await;
                    loop {
                        match stage(&app).await {
                            Ok(Some(v)) => {
                                tracing::info!("update {v} staged; it runs from the next launch");
                            }
                            Ok(None) => {}
                            Err(e) => tracing::warn!("background update: {e}"),
                        }
                        tokio::time::sleep(EVERY).await;
                    }
                });
            }
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
