//! update — Machine updates itself from GitHub releases.
//!
//! The endpoint (`latest.json` of the newest release) and the minisign public key live in
//! `tauri.conf.json`; the private key signs releases in CI and never enters the repo.
//!
//! On macOS and Linux a new version installs itself in the background (a minute after launch, then
//! every 6 hours): the bundle on disk is replaced and the running app keeps going, so the next launch
//! is the new version, and "For you" offers a restart meanwhile. On Windows the installer replaces a
//! running app by closing it, so there the update waits for the person's click (databayt/machine#31).
//! Teammates who never opened the update link stayed on old builds for days.

use std::{
    sync::{Mutex, PoisonError},
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Runtime,
    plugin::{Builder, TauriPlugin},
};
use tauri_plugin_updater::UpdaterExt;
use ts_rs::TS;

/// A newer version that is ready to install.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "update/types.ts")]
pub struct UpdateInfo {
    /// True when this version is already installed on disk and only a restart is missing.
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
    answer.map(|u| UpdateInfo { staged: is_staged(&u.version), ..u })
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
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| UpdaterError::Install(e.to_string()))?;
    app.restart()
}

/// The version installed in the background this run, waiting for a restart.
static STAGED: Mutex<Option<String>> = Mutex::new(None);

fn is_staged(version: &str) -> bool {
    STAGED.lock().unwrap_or_else(PoisonError::into_inner).as_deref() == Some(version)
}

/// Whether this platform installs in the background (the bundle can be swapped under a running app).
#[must_use]
pub const fn installs_in_background() -> bool {
    !cfg!(target_os = "windows")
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
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| UpdaterError::Install(e.to_string()))?;
    *STAGED.lock().unwrap_or_else(PoisonError::into_inner) = Some(update.version.clone());
    Ok(Some(update.version))
}

/// `update_restart` — restarts into the version staged on disk.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
fn update_restart<R: Runtime>(app: AppHandle<R>) {
    app.restart();
}

const FIRST_PASS: Duration = Duration::from_mins(1);
const EVERY: Duration = Duration::from_hours(6);

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("update")
        .invoke_handler(tauri::generate_handler![update_check, update_install, update_restart])
        .setup(|app, _| {
            // Debug builds (tauri dev) never replace themselves with a release bundle.
            if installs_in_background() && !cfg!(debug_assertions) {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(FIRST_PASS).await;
                    loop {
                        match stage(&app).await {
                            Ok(Some(v)) => tracing::info!("update {v} installed; it runs from the next launch"),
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
