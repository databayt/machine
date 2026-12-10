//! The commands that read the saved seat threads.

use super::{
    thread::{dir, list_in, load_in, valid_thread_id},
    types::{SeatThread, SeatThreadSummary},
};

/// `seat_threads` — every saved seat thread, newest first, without its turns.
#[tauri::command]
pub(super) async fn seat_threads() -> Vec<SeatThreadSummary> {
    tokio::task::spawn_blocking(|| dir().map(|d| list_in(&d)).unwrap_or_default()).await.unwrap_or_default()
}

/// `seat_thread` — one saved thread with its turns, or `null` when there is none (or the id is not one).
#[tauri::command]
pub(super) async fn seat_thread(id: String) -> Option<SeatThread> {
    if !valid_thread_id(&id) {
        return None;
    }
    tokio::task::spawn_blocking(move || dir().ok().and_then(|d| load_in(&d, &id))).await.ok().flatten()
}
