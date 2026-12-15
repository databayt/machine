//! The language of a turn: what the reply is written and spoken in.

use super::Actor;

/// `ar` when most letters are Arabic, else `en`.
#[must_use]
pub fn script_lang(text: &str) -> &'static str {
    let arabic = |c: char| matches!(c, '\u{600}'..='\u{6FF}' | '\u{750}'..='\u{77F}' | '\u{FB50}'..='\u{FDFF}' | '\u{FE70}'..='\u{FEFF}');
    let (ar, all) = text.chars().filter(|c| c.is_alphabetic()).fold((0, 0), |(a, n), c| (a + usize::from(arabic(c)), n + 1));
    if ar * 2 > all { "ar" } else { "en" }
}

impl Actor {
    /// The language the piece was decoded in when it is `ar` or `en`, else the script of its words, else the page's.
    /// The session decodes in its current language, which may differ from the page's: the reply follows the decoder.
    pub(super) fn lang_of(&self, text: &str, decoded: Option<&str>) -> String {
        decoded
            .filter(|l| matches!(*l, "ar" | "en"))
            .map(str::to_owned)
            .or_else(|| text.chars().any(char::is_alphabetic).then(|| script_lang(text).to_owned()))
            .or_else(|| self.hint.clone().filter(|l| matches!(l.as_str(), "ar" | "en")))
            .unwrap_or_else(|| "en".to_owned())
    }
}
