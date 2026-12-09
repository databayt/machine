use std::sync::Arc;

use tauri::{Runtime, State, ipc::Invoke};

use super::{
    exec::Executor,
    types::{Activity, ComputerStatus},
};

/// `computer_status` — what the OS lets Kun do (Accessibility, Screen Recording) and the runs using it.
#[tauri::command]
pub(super) async fn computer_status(exec: State<'_, Arc<Executor>>) -> Result<ComputerStatus, String> {
    let exec = Arc::clone(&exec);
    tokio::task::spawn_blocking(move || exec.status()).await.map_err(|e| e.to_string())
}

/// `computer_activity` — the latest mutating calls, oldest first (the activity log).
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its State by value")]
pub(super) fn computer_activity(exec: State<'_, Arc<Executor>>) -> Vec<Activity> {
    exec.activity()
}

/// `computer_stop` — takes full control from every run (the Stop button). Returns how many had it.
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its State by value")]
pub(super) fn computer_stop(exec: State<'_, Arc<Executor>>) -> usize {
    exec.stop_all()
}

/// This feature's commands, private to the file for the reason `door` gives.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![computer_status, computer_activity, computer_stop]
}
