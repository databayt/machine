//! The hint at the start of a conversation: on a Mac, when the best voice installed for the language is a compact one, the
//! person is told how to download a better one (machine#210). On Windows, when a language has no installed voice, the person
//! is told where to add one and that its replies stay text (machine#217). The question goes to the speech engine's own
//! thread, so it runs off the caller and the hint can come a moment after the start.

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

/// The Windows hint, when a voice is missing: which languages have none, and where to add one (`missing` holds `ar` and
/// `en`). In the conversation's language (English when it is not known). `None` when nothing is missing.
#[cfg_attr(not(windows), allow(dead_code))] // only the Windows voice uses it
#[must_use]
pub(super) fn win_notice_text(lang: Option<&str>, missing: &[&str]) -> Option<String> {
    if missing.is_empty() {
        return None;
    }
    if lang == Some("ar") && missing.len() > 1 {
        return Some("لا يوجد صوت عربي ولا إنجليزي مثبّت على هذا الجهاز، فتبقى الردود العربية والإنجليزية نصاً. لإضافتهما: الإعدادات ← الوقت واللغة ← الكلام ← إدارة الأصوات ← إضافة أصوات ← العربية أو الإنجليزية.".to_owned());
    }
    if lang == Some("ar") {
        let (kind, name) = if missing[0] == "ar" { ("عربي", "العربية") } else { ("إنجليزي", "الإنجليزية") };
        return Some(format!("لا يوجد صوت {kind} مثبّت على هذا الجهاز، فتبقى الردود {name} نصاً. لإضافته: الإعدادات ← الوقت واللغة ← الكلام ← إدارة الأصوات ← إضافة أصوات ← {name}."));
    }
    let names: Vec<&str> = missing.iter().map(|l| if *l == "ar" { "Arabic" } else { "English" }).collect();
    let (list, either) = (names.join(" and "), names.join(" or "));
    let (voice, is, one) = if names.len() == 1 { ("voice", "is", "one") } else { ("voices", "are", "them") };
    Some(format!("No {list} {voice} {is} installed on this computer, so {list} replies stay text. To add {one}: Settings → Time & language → Speech → Manage voices → Add voices → {either}."))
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

/// The languages whose voice matters on Windows: both, whatever the page's. A turn may be in either (the session follows
/// what is spoken), and a reply in a language with no voice stays text, so the person is told at the start.
#[cfg_attr(not(windows), allow(dead_code))] // only the Windows voice uses it
fn every_language() -> Vec<&'static str> {
    asked(None)
}

/// Looks at the installed voices in the background and sends a `Notice` when a language has none. A language the engine does
/// not answer for is not counted as missing. The session must still be the current one when the answer comes.
#[cfg(windows)]
pub(super) fn check(lang: Option<&str>, session: u32, active: Arc<AtomicU32>, sink: ConverseSink) {
    use crate::voice::types::ConverseEvent;
    use std::sync::atomic::Ordering;
    let (said, langs) = (lang.map(str::to_owned), every_language());
    let _ = std::thread::Builder::new().name("kun-voice-notice".into()).spawn(move || {
        let missing: Vec<&str> = langs.into_iter().filter(|l| crate::voice::speaker_win::has_voice(l) == Some(false)).collect();
        if let Some(text) = win_notice_text(said.as_deref(), &missing)
            && active.load(Ordering::Acquire) == session
        {
            sink(ConverseEvent::Notice { session, text });
        }
    });
}

#[cfg(not(any(target_os = "macos", windows)))]
pub(super) fn check(_lang: Option<&str>, _session: u32, _active: Arc<AtomicU32>, _sink: ConverseSink) {
    let _ = asked(None);
}

#[cfg(test)]
#[path = "actions_notice_test.rs"]
mod tests;
