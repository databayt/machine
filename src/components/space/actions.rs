//! The commands the page calls.

use tauri::{AppHandle, Runtime, ipc::Invoke};
use tauri_plugin_dialog::DialogExt;

use super::{
    store::{self, Saved},
    types::{Space, SpaceError},
};
use crate::settings;

fn machine() -> Result<std::path::PathBuf, SpaceError> {
    settings::machine_dir().map_err(|e| SpaceError::Io(e.to_string()))
}

/// `own` — whether this Kun works for someone other than databayt.
#[tauri::command(async)]
fn own() -> bool {
    store::own()
}

/// `load` — what the person wrote, also while the space is off; nothing when they never did.
#[tauri::command(async)]
fn load() -> Result<Option<Space>, SpaceError> {
    match store::read_in(&machine()?) {
        Saved::Nothing => Ok(None),
        Saved::Space(s) => Ok(Some(*s)),
        Saved::Damaged => Err(SpaceError::Damaged),
    }
}

/// `save` — checks and stores the space. The page restarts the app when `on` changed: what other features keep in memory was
/// read from the other side.
#[tauri::command(async)]
fn save(space: Space) -> Result<Space, SpaceError> {
    let home = dirs::home_dir().ok_or(SpaceError::Invalid("bad_folder"))?;
    store::save_in(&machine()?, &home, space)
}

/// `pick_folder` — the system's folder picker; nothing when it was cancelled.
#[tauri::command]
async fn pick_folder<R: Runtime>(app: AppHandle<R>) -> Result<Option<String>, SpaceError> {
    let chosen = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder()).await.map_err(|e| SpaceError::Io(e.to_string()))?;
    Ok(chosen.and_then(|p| p.into_path().ok()).map(|p| p.display().to_string()))
}

/// `export` — writes `text` (the setup as the page packed it) where the person says; whether it was saved.
#[tauri::command]
async fn export<R: Runtime>(app: AppHandle<R>, text: String) -> Result<bool, SpaceError> {
    let chosen = tauri::async_runtime::spawn_blocking(move || app.dialog().file().set_file_name("kun-setup.json").blocking_save_file())
        .await
        .map_err(|e| SpaceError::Io(e.to_string()))?;
    let Some(path) = chosen.and_then(|p| p.into_path().ok()) else { return Ok(false) };
    std::fs::write(path, text)?;
    Ok(true)
}

/// `restart` — starts the app again, on the side that was just saved.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // Tauri hands the app over by value
fn restart<R: Runtime>(app: AppHandle<R>) {
    app.request_restart();
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![own, load, save, pick_folder, export, restart]
}
