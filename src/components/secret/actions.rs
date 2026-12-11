use std::sync::Arc;

use tauri::{Runtime, State, ipc::Invoke};

use super::{gate::Gate, types::Ask};

/// `secret_open` — the requests still waiting for a person (a card that mounts after the event asks for them).
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its State by value")]
pub(super) fn secret_open(gate: State<'_, Arc<Gate>>) -> Vec<Ask> {
    gate.open()
}

/// `secret_answer` — the person's answer: a value saves it to the keychain, none declines. The value is checked and
/// written here and goes nowhere else; the error is a sentence without it.
#[tauri::command]
pub(super) async fn secret_answer(gate: State<'_, Arc<Gate>>, id: String, value: Option<String>) -> Result<(), String> {
    let gate = Arc::clone(&gate);
    tokio::task::spawn_blocking(move || gate.answer(&id, value)).await.map_err(|e| e.to_string())?
}

/// This feature's commands, private to the file for the reason `door` gives.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![secret_open, secret_answer]
}
