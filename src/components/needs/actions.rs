use tauri::{Runtime, ipc::Invoke};

use super::{chats, gh, types::NeedsView};

/// Chats whose last turn ended on a question, and agents stopped on a usage limit.
#[tauri::command(async)]
fn waiting_chats() -> NeedsView {
    chats::waiting_now()
}

/// The org's issues that wait on this login.
#[tauri::command]
async fn waiting_issues() -> NeedsView {
    gh::waiting().await
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![waiting_chats, waiting_issues]
}
