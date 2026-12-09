use tauri::{Runtime, ipc::Invoke};

use super::{
    apply::apply_with,
    catalog::load_launchers,
    status::{real_targets, shell, view_now},
    types::{LauncherError, LaunchersView},
};

/// `launchers_status` — each launcher: its command, whether the program is installed, whether it is
/// in the block.
#[tauri::command]
async fn launchers_status() -> Result<LaunchersView, LauncherError> {
    tokio::task::spawn_blocking(view_now)
        .await
        .map_err(|e| LauncherError::Other(e.to_string()))
}

/// `launchers_apply` — makes `enabled` (launcher ids) the managed block, in every shell file, and
/// sets opencode's `"permission": "allow"` when `o` is on. Returns the new state.
#[tauri::command]
async fn launchers_apply(enabled: Vec<String>) -> Result<LaunchersView, LauncherError> {
    tokio::task::spawn_blocking(move || {
        let launchers = load_launchers()?;
        let home = dirs::home_dir().ok_or_else(|| LauncherError::Other("no home folder".into()))?;
        apply_with(&launchers, &enabled, &real_targets(), shell(), &home)?;
        Ok(view_now())
    })
    .await
    .map_err(|e| LauncherError::Other(e.to_string()))?
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![launchers_status, launchers_apply]
}
