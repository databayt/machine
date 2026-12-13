//! The commands of a live conversation (`CONVERSE.md`). They sit beside the dictation commands and share their session slot:
//! starting either one cancels the other.

use std::sync::Arc;

use tauri::ipc::{Channel, InvokeBody, Request};

use super::{
    actions::{SESSIONS, feed_args, prepare},
    converse::{
        self, CURRENT, ConverseConfig, HISTORY_MAX,
        io::{Brain, Speaker},
    },
    queries::scope_from,
    speaker::SaySpeaker,
    talk::TalkBrain,
    types::{ChatTurn, ConverseEvent, VoiceError},
};

/// The voice of replies. A neural speaker is one more `Speaker` chosen here; nothing else changes.
fn speaker() -> Arc<dyn Speaker> {
    Arc::new(SaySpeaker::default())
}

fn brain() -> Arc<dyn Brain> {
    Arc::new(TalkBrain)
}

/// `voice_converse_start` — begins a live conversation on `on_event`; returns its id. `lang` is `ar` / `en` / `auto`,
/// `history` the turns so far (the last 20 are kept), `dept` and `repo` scope the hotwords and the brain.
#[tauri::command]
pub(super) async fn voice_converse_start(
    lang: Option<String>,
    dept: Option<String>,
    repo: Option<String>,
    history: Option<Vec<ChatTurn>>,
    on_event: Channel<ConverseEvent>,
) -> Result<u32, VoiceError> {
    let ready = prepare(lang.as_deref(), None, &scope_from(dept.as_deref(), repo.as_deref(), None, None))?;
    let mut history = history.unwrap_or_default();
    history.retain(|t| (t.role == "user" || t.role == "assistant") && !t.text.trim().is_empty());
    history.drain(..history.len().saturating_sub(HISTORY_MAX));
    let sink: converse::ConverseSink = Arc::new(move |e| {
        let _ = on_event.send(e);
    });
    Ok(SESSIONS.start(|id, active| {
        let mut cfg = ConverseConfig::new(id, active, ready.hint, ready.hot_prompt);
        cfg.session.interims = ready.interims;
        (cfg.history, cfg.dept, cfg.repo) = (history, dept, repo);
        let handle = converse::spawn(cfg, ready.transcriber, brain(), speaker(), sink);
        CURRENT.set(id, handle.clone());
        handle.session()
    }))
}

/// `voice_converse_feed` — raw body: little-endian f32 mono samples; headers `x-session` and `x-rate`.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // tauri hands the request over by value
pub(super) fn voice_converse_feed(request: Request<'_>) -> Result<(), VoiceError> {
    if !matches!(request.body(), InvokeBody::Raw(_)) {
        return Err(VoiceError::Invalid("send raw PCM bytes"));
    }
    let (id, pcm) = feed_args(&request)?;
    CURRENT.with(id, |h| h.feed(pcm));
    Ok(())
}

/// `voice_converse_playback` — whether reply audio is audible now; speech over it is a barge-in only while `true`.
#[tauri::command]
pub(super) fn voice_converse_playback(session: u32, playing: bool) {
    CURRENT.with(session, |h| h.playing(playing));
}

/// `voice_converse_interrupt` — cancel the reply in flight.
#[tauri::command]
pub(super) fn voice_converse_interrupt(session: u32) {
    CURRENT.with(session, converse::ConverseHandle::interrupt);
}

/// `voice_converse_mute` — muted input is dropped before the VAD.
#[tauri::command]
pub(super) fn voice_converse_mute(session: u32, muted: bool) {
    CURRENT.with(session, |h| h.mute(muted));
}

/// `voice_converse_stop` — end the conversation; `Closed` follows.
#[tauri::command]
pub(super) fn voice_converse_stop(session: u32) {
    CURRENT.with(session, converse::ConverseHandle::stop);
}
