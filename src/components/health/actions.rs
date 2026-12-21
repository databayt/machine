use tauri::{AppHandle, Emitter, Runtime, ipc::Invoke};
use tauri_plugin_updater::UpdaterExt;

use super::{
    check::{CHECKED, check_now, with_staged},
    last_error::{self, Stage},
    place,
    staging::fail,
    status::{self, UpdateStatus},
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
                status::note(fresh.clone());
                let _ = emitter.emit("update://fresh", with_staged(fresh.clone()));
            },
        )
        .await?;
    status::note(answer.clone());
    Ok(with_staged(answer))
}

/// `update_status` — this version, when it was last checked, the newer one found, and the last saved
/// failure. Read from memory and disk: no network.
#[tauri::command]
fn update_status() -> UpdateStatus {
    status::current()
}

/// `update_install` — downloads, verifies the signature, installs and restarts. Called only after
/// the person confirms. Every failure is saved (`last_error`) so the Health tab can show it.
#[tauri::command]
async fn update_install<R: Runtime>(app: AppHandle<R>) -> Result<(), UpdaterError> {
    let current = env!("CARGO_PKG_VERSION");
    let updater = app
        .updater()
        .map_err(|e| fail(current, Stage::Install, UpdaterError::Install(e.to_string())))?;
    let update = updater
        .check()
        .await
        .map_err(|e| fail(current, Stage::Download, UpdaterError::Check(e.to_string())))?
        .ok_or(UpdaterError::Nothing)?;
    let version = update.version.clone();
    #[cfg(windows)]
    {
        // The installer ends this process, so it runs from the exit event (every exit hook first).
        keep(update).await.map_err(|e| fail(&version, Stage::Download, e))?;
        last_error::clear();
        app.restart()
    }
    #[cfg(not(windows))]
    {
        update
            .download_and_install(|_, _| {}, || {})
            .await
            .map_err(|e| fail(&version, Stage::Install, UpdaterError::Install(e.to_string())))?;
        last_error::clear();
        app.restart()
    }
}

/// `update_restart` — restarts into the version staged (on Windows the exit hook installs it and reopens).
/// A sync command runs on the main thread, where `restart()` relaunches at once and sends no exit event:
/// the hook would never run and the old version would come back. `request_restart()` always sends it.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
fn update_restart<R: Runtime>(app: AppHandle<R>) {
    super::idle::write_marker(None);
    app.request_restart();
}

/// `update_page` — the page says where the person is and whether a restart would lose something on it.
#[tauri::command]
fn update_page(url: Option<String>, held: bool) {
    place::set(url, held);
}

/// `update_back` — the page to open again after a silent update; answered once.
#[tauri::command]
fn update_back() -> Option<String> {
    // The page can ask before the window is first shown, which is what reads the marker outside macOS.
    super::idle::quiet_start();
    place::take_back()
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![update_check, update_status, update_install, update_restart, update_page, update_back]
}
