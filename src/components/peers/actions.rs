use tauri::{Runtime, ipc::Invoke};

use super::{
    scan::{self, Dirs},
    types::Peer,
};

/// `peers_list` — the sessions that can be tagged with `@session`: Machine chats and recent Claude Code sessions,
/// newest first, filtered by `query` (title, repo, lane or id). Private chats are never in it.
#[tauri::command]
pub(super) async fn peers_list(query: Option<String>) -> Vec<Peer> {
    tokio::task::spawn_blocking(move || Dirs::real().map(|d| scan::list(&d, query.as_deref(), scan::now())).unwrap_or_default()).await.unwrap_or_default()
}

/// This feature's commands, private to the file for the reason `door` gives.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![peers_list]
}
