//! The hint at the start of a conversation: when the best voice installed for the language is a compact one, the person
//! is told how to download a better one (machine#210). The question goes to the speech engine's own thread, so it runs
//! off the caller and the hint can come a moment after the start.

use std::sync::{Arc, atomic::AtomicU32};

use crate::voice::converse::ConverseSink;

/// A voice of this quality or better (2 enhanced, 3 premium) needs no hint.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))] // only the macOS voice uses it
const GOOD_ENOUGH: i64 = 2;

/// Whether to show the hint: no language asked about has a voice of enough quality. `None` is no voice at all.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))] // only the macOS voice uses it
#[must_use]
pub(super) fn wants_notice(best: &[Option<i64>]) -> bool {
    best.iter().all(|q| q.is_none_or(|q| q < GOOD_ENOUGH))
}

/// The hint, in the conversation's language (English when it is not known).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))] // only the macOS voice uses it
#[must_use]
pub(super) fn notice_text(lang: Option<&str>) -> &'static str {
    if lang == Some("ar") {
        "عشان صوت أطبع: إعدادات النظام ← تسهيلات الاستخدام ← المحتوى المنطوق ← صوت النظام ← إدارة الأصوات، ونزّل صوت Premium."
    } else {
        "For a more natural voice: System Settings → Accessibility → Spoken Content → System voice → Manage Voices, then download a Premium voice."
    }
}

/// The languages whose voice decides: the conversation's own, else both.
fn asked(lang: Option<&str>) -> Vec<&'static str> {
    match lang {
        Some("ar") => vec!["ar"],
        Some("en") => vec!["en"],
        _ => vec!["en", "ar"],
    }
}

/// Looks at the installed voices in the background and sends a `Notice` when the best one is a compact voice. The session
/// must still be the current one when the answer comes.
#[cfg(target_os = "macos")]
pub(super) fn check(lang: Option<&str>, session: u32, active: Arc<AtomicU32>, sink: ConverseSink) {
    use crate::voice::types::ConverseEvent;
    use std::sync::atomic::Ordering;
    let (said, langs) = (lang.map(str::to_owned), asked(lang));
    let _ = std::thread::Builder::new().name("kun-voice-notice".into()).spawn(move || {
        let best: Vec<Option<i64>> = langs.iter().map(|l| crate::voice::speaker_av::best_quality(l)).collect();
        if wants_notice(&best) && active.load(Ordering::Acquire) == session {
            sink(ConverseEvent::Notice { session, text: notice_text(said.as_deref()).to_owned() });
        }
    });
}

#[cfg(not(target_os = "macos"))]
pub(super) fn check(_lang: Option<&str>, _session: u32, _active: Arc<AtomicU32>, _sink: ConverseSink) {
    let _ = asked(None);
}

#[cfg(test)]
#[path = "actions_notice_test.rs"]
mod tests;
