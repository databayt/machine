//! The overlay's commands for live voice (`voice.rs` does the work).

use std::time::Instant;

use serde_json::json;

use super::{
    state::backend,
    types::WebError,
    voice::{SEAT, end, metric, mute, progress, start, state_of},
    voice_page::{VoiceState, VoiceTurn, failure_kind},
};

/// One start at a time: a second press while the seat is being briefed is refused, not raced.
static STARTING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[tauri::command]
pub(super) async fn web_voice_start(dept: Option<String>, repo: Option<String>, lang: String, private: Option<bool>) -> Result<(), WebError> {
    use std::sync::atomic::Ordering;
    // The call sends the person's speech to ChatGPT: a department that works on private data gets none, nor does a
    // chat that holds client data, like every web seat.
    crate::voice::ensure_live(dept.as_deref(), private == Some(true)).await.map_err(|e| WebError::Page(e.to_string()))?;
    let lang = if lang == "en" { "en" } else { "ar" };
    if STARTING.swap(true, Ordering::AcqRel) {
        return Err(WebError::Busy(SEAT.into()));
    }
    let t0 = Instant::now();
    let out = match backend() {
        Ok(b) => start(b.as_ref(), dept.as_deref(), repo.as_deref(), lang).await,
        Err(e) => Err(e),
    };
    STARTING.store(false, Ordering::Release);
    if let Err(e) = &out {
        metric(&json!({ "engine": "chatgpt", "ok": false, "reason": failure_kind(&e.to_string()), "ms": t0.elapsed().as_millis() }));
    }
    out
}

#[tauri::command]
pub(super) async fn web_voice_progress() -> String {
    progress()
}

#[tauri::command]
pub(super) async fn web_voice_state() -> Result<VoiceState, WebError> {
    state_of(backend()?.as_ref()).await
}

#[tauri::command]
pub(super) async fn web_voice_mute(on: bool) -> Result<(), WebError> {
    mute(backend()?.as_ref(), on).await
}

#[tauri::command]
pub(super) async fn web_voice_end() -> Result<Vec<VoiceTurn>, WebError> {
    end(backend()?.as_ref()).await
}
