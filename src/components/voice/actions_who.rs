//! The commands of the voice-learning switch (machine#242) and the feeds a dictation and a conversation send their pieces
//! through. Learning is on by default; off stops learning and scoring and downloads nothing, and keeps what was learned
//! until Forget.

use std::sync::{
    Arc,
    atomic::{AtomicU32, Ordering},
};

use super::{
    converse::ConverseSink,
    ear::{
        learn::Source,
        who::{Feed, Notify, Who},
    },
    types::{ConverseEvent, VoiceError, VoiceIdStatus},
};

/// What the voice screen says the first time the voice is known.
#[must_use]
pub(super) fn learned_note(lang: Option<&str>) -> &'static str {
    if lang == Some("ar") { "أعرف صوتك الآن. يبقى على هذا الجهاز." } else { "I know your voice now. It stays on this computer." }
}

/// Starts the speaker model's download, only when learning is on.
pub(super) fn fetch_if_on(on: bool, fetch: impl FnOnce()) {
    if on {
        fetch();
    }
}

fn fetch_model() {
    #[cfg(feature = "voice")]
    super::ear::print::fetch_missing();
}

/// The feed of a dictation, or `None` when there is no learner.
pub(super) fn dictation_feed() -> Option<Feed> {
    let who = Who::global()?;
    fetch_if_on(who.on(), fetch_model);
    Some(who.feed(Source::Dictation, None))
}

/// The feed of a live conversation. A chat that is private, or whose page did not say it is not, feeds nothing. The
/// person is told once, on the voice screen, when the voice becomes known.
pub(super) fn live_feed(private_chat: Option<bool>, lang: Option<&str>, session: u32, active: Arc<AtomicU32>, sink: ConverseSink) -> Option<Feed> {
    let who = Who::global()?;
    fetch_if_on(who.on(), fetch_model);
    if private_chat != Some(false) {
        return None;
    }
    let text = learned_note(lang);
    let notify: Notify = Arc::new(move || {
        if active.load(Ordering::Acquire) == session {
            sink(ConverseEvent::Notice { session, text: text.to_owned() });
        }
    });
    Some(who.feed(Source::Live, Some(notify)))
}

fn nothing() -> VoiceIdStatus {
    VoiceIdStatus { on: false, learned: false, pieces: 0, needed: 8, dictate: 2 }
}

/// `voice_id_status` — the switch and how much is learned.
#[tauri::command(async)]
pub(super) fn voice_id_status() -> VoiceIdStatus {
    Who::global().map_or_else(nothing, |w| w.status())
}

/// `voice_id_set` — turns learning and scoring on or off; returns the new status. Turning it on starts the model's download.
#[tauri::command(async)]
pub(super) fn voice_id_set(on: bool) -> Result<VoiceIdStatus, VoiceError> {
    let who = Who::global().ok_or(VoiceError::Invalid("voice learning is not available"))?;
    who.set_on(on).map_err(|e| VoiceError::Model(e.to_string()))?;
    fetch_if_on(on, fetch_model);
    Ok(who.status())
}

/// `voice_id_forget` — deletes what was learned; returns the new status.
#[tauri::command(async)]
pub(super) fn voice_id_forget() -> Result<VoiceIdStatus, VoiceError> {
    let who = Who::global().ok_or(VoiceError::Invalid("voice learning is not available"))?;
    who.forget().map_err(|e| VoiceError::Model(e.to_string()))?;
    Ok(who.status())
}

#[cfg(test)]
#[path = "actions_who_test.rs"]
mod tests;
