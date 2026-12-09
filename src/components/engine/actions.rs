use tauri::{Runtime, ipc::Invoke};

use super::{
    queries::{claude_dir, kun_dir, read_state, read_status},
    types::{EngineError, EngineStatus, HealthReport, LiveState, UpdateReport},
    update::{pull, run_health},
};

/// `status` — checkout path, commit, behind count, last health.
#[tauri::command]
async fn status() -> Result<EngineStatus, EngineError> {
    read_status(&kun_dir()).await
}

/// `update` — `git pull --ff-only` on the checkout.
#[tauri::command]
async fn update() -> Result<UpdateReport, EngineError> {
    pull(&kun_dir()).await
}

/// `health` — run health.sh and return its output.
#[tauri::command]
async fn health() -> Result<HealthReport, EngineError> {
    run_health(&kun_dir()).await
}

/// `state` — `~/.claude/state/aware.md`.
#[tauri::command]
async fn state() -> Result<LiveState, EngineError> {
    read_state(&claude_dir()).await
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![status, update, health, state]
}
