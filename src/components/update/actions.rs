use tauri::{AppHandle, Emitter, Runtime, ipc::Invoke};
use tauri_plugin_updater::UpdaterExt;

use super::{
    check::{CHECKED, check_now, with_staged},
    types::{UpdateInfo, UpdaterError},
};
#[cfg(windows)]
use super::staging::keep;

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

/// `update_restart` — restarts into the version staged (on Windows the exit hook installs it and reopens).
/// A sync command runs on the main thread, where `restart()` relaunches at once and sends no exit event:
/// the hook would never run and the old version would come back. `request_restart()` always sends it.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
fn update_restart<R: Runtime>(app: AppHandle<R>) {
    app.request_restart();
}


/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![update_check, update_install, update_restart]
}
