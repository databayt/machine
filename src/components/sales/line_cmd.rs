//! sales — the commands of the outreach line and its chats, and their live producers.

use tauri::{AppHandle, Runtime};

use super::{
    actions::kun,
    line::{ChatAction, ChatMessage, ChatRow, LineAction, LineState},
    pair::LinePair,
    remote_line,
    types::SalesError,
    watch,
};

/// `sales_line` — the line now: paused or running, the daily cap, the quiet hours and the stopped waves.
#[tauri::command]
pub(super) async fn sales_line() -> Result<LineState, SalesError> {
    remote_line::line_state(&kun()?).await
}

/// `sales_line_act` — one control: `pause`, `resume`, `stopWave` or `startWave` (with `wave`), `setCap` (with `cap`). The page asks
/// for a yes before it calls this; the line is answered as it is after.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_line_act(action: String, wave: Option<String>, cap: Option<u32>) -> Result<LineState, SalesError> {
    remote_line::line_act(&kun()?, &LineAction::new(&action, wave.as_deref(), cap)?).await
}

/// `sales_line_pair_state` — whether a `WhatsApp` number is linked to the line.
#[tauri::command]
pub(super) async fn sales_line_pair_state() -> Result<LinePair, SalesError> {
    remote_line::pair_state(&kun()?).await
}

/// `sales_line_pair` — starts linking a number: a QR, or with `number` a code to type on that phone. The page asks for a yes first.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_line_pair(number: Option<String>) -> Result<LinePair, SalesError> {
    remote_line::pair(&kun()?, number.as_deref()).await
}

/// `sales_line_watch` — the same for `sales_line`: `sales-line://live`.
#[tauri::command]
pub(super) async fn sales_line_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    watch::line(&app, on);
}

/// `sales_chats` — the live chats, newest first as the line sorts them.
#[tauri::command]
pub(super) async fn sales_chats() -> Result<Vec<ChatRow>, SalesError> {
    remote_line::chats(&kun()?).await
}

/// `sales_chats_watch` — the same for `sales_chats`: `sales-chats://live`.
#[tauri::command]
pub(super) async fn sales_chats_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    watch::chats(&app, on);
}

/// `sales_chat_messages` — one chat's messages, read when it is opened (not watched).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_chat_messages(company_id: String) -> Result<Vec<ChatMessage>, SalesError> {
    remote_line::chat_messages(&kun()?, &company_id).await
}

/// `sales_chat_act` — takes a chat over (`takeover`) or gives it back (`giveback`). The page asks for a yes first.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
pub(super) async fn sales_chat_act(company_id: String, action: String) -> Result<(), SalesError> {
    remote_line::chat_act(&kun()?, &company_id, ChatAction::new(&action)?).await
}
