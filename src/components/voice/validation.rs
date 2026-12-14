//! What speech may leave this computer. A live conversation goes to the `ChatGPT` seat or to kun's talk route, and a
//! long dictation may go to a pool worker, so a department that works on private data gets neither: the rule of
//! `chat/clean.rs` and of every web seat. A class that cannot be read is refused too.

use std::path::Path;

use super::{eval, types::VoiceError};
use crate::pack::{self, DataClass};

/// Only own data may leave; private data, or a class nobody could read (`None`), stays.
#[must_use]
pub(super) fn may_leave(class: Option<DataClass>) -> bool {
    class == Some(DataClass::Own)
}

/// The rule of a live conversation: [`may_leave`], and never from a chat that holds client data (`private_chat`).
///
/// # Errors
/// [`VoiceError::PrivateLive`] or [`VoiceError::ClassUnknown`].
pub(super) fn live_verdict(class: Option<DataClass>, private_chat: bool) -> Result<(), VoiceError> {
    match class {
        None => Err(VoiceError::ClassUnknown),
        Some(_) if may_leave(class) && !private_chat => Ok(()),
        Some(_) => Err(VoiceError::PrivateLive),
    }
}

/// Whether the messages of the chat on screen may go with a live turn (machine#223, the owner's rule of 2026-12-14): the
/// department's data may leave ([`may_leave`]) AND the page said the chat is not private. An absent answer reads as
/// private, so a page that forgot to say sends nothing. It runs on every push, never once: a chat can turn private
/// while a conversation is open. It guards only the `chat` field; the turn itself is not refused (see `voice_converse_start`).
#[must_use]
pub(super) fn chat_may_go(class: Option<DataClass>, private_chat: Option<bool>) -> bool {
    may_leave(class) && private_chat == Some(false)
}

/// The data class of `dept` in the kun checkout at `kun`; `None` when the name cannot be a department's. A pack that
/// names no class is own data, as for every other guard.
#[must_use]
pub(super) fn class_in(kun: &Path, dept: &str) -> Option<DataClass> {
    pack::meta_in(kun, dept).ok().map(|m| m.data)
}

/// The class of the department the speech belongs to: the page's pick (the one the call is briefed and scoped
/// with), else the department a chat run resolves to.
fn class_of(pick: Option<&str>) -> Option<DataClass> {
    let kun = pack::kun_dir().ok()?;
    if let Some(dept) = pick {
        return class_in(&kun, dept);
    }
    let settings = crate::settings::load().ok()?;
    let resolved = crate::profile::current().ok()?;
    class_in(&kun, &crate::chat::department_for(&resolved.profile, &settings.department, None))
}

/// The class of the department a conversation was started for; `None` when it cannot be read.
pub(super) async fn class_for(dept: Option<&str>) -> Option<DataClass> {
    let pick = dept.map(str::trim).filter(|d| !d.is_empty()).map(str::to_owned);
    tokio::task::spawn_blocking(move || class_of(pick.as_deref())).await.ok().flatten()
}

/// Checks that a live conversation may start for `dept`, from a chat that is private or not.
///
/// # Errors
/// As [`live_verdict`].
pub async fn ensure_live(dept: Option<&str>, private_chat: bool) -> Result<(), VoiceError> {
    live_verdict(class_for(dept).await, private_chat)
}

/// Whether the dictated audio of `dept` may go to a remote speech engine (a pool worker).
pub(super) async fn audio_may_leave(dept: Option<&str>) -> bool {
    may_leave(class_for(dept).await)
}

/// What one dictation was, for capture mode.
pub(super) struct Heard<'a> {
    /// The page's little-endian f32 samples, at the microphone's rate.
    pub(super) raw: &'a [u8],
    pub(super) rate: u32,
    pub(super) lang: &'a str,
    pub(super) dept: Option<&'a str>,
    pub(super) private_chat: bool,
    pub(super) draft: &'a str,
}

/// Capture mode (`EVAL.md`): while a `RECORD` file sits in the clip folder, a finished dictation in an open chat of
/// an own-data department is saved there with its draft text, for the scorecard. Never for private data. It returns
/// at once: the privacy check and the write run after the transcript is on its way; a failed save is only logged.
pub(super) fn capture(h: &Heard<'_>) {
    if h.private_chat {
        return;
    }
    let Some(dir) = eval::default_dir().filter(|d| eval::capture_wanted(d)) else { return };
    let (raw, rate, lang, dept, draft) = (h.raw.to_vec(), h.rate, h.lang.to_owned(), h.dept.map(str::to_owned), h.draft.to_owned());
    tokio::spawn(async move {
        if !eval::capture_allowed(class_for(dept.as_deref()).await, false) {
            return;
        }
        let saved = tokio::task::spawn_blocking(move || {
            let samples: Vec<f32> = raw.as_chunks::<4>().0.iter().map(|b| f32::from_le_bytes(*b)).collect();
            eval::save_capture(&dir, &samples, rate, &lang, &draft)
        });
        if let Ok(Err(e)) = saved.await {
            tracing::warn!("voice capture: {e}");
        }
    });
}

#[cfg(test)]
#[path = "validation_test.rs"]
mod tests;
