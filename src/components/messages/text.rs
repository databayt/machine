//! Text the way the page's JavaScript read it: which characters are space, and what trimming a line leaves. The subjects, the
//! reply and forward drafts and the lists they feed were written against these rules, so the Rust versions follow them rather
//! than `char::is_whitespace` (which counts U+0085 and not U+FEFF).

/// What JavaScript's `\s` and `trim` treat as space.
pub(super) const JS_SPACE: &str = r"\t\n\x0B\x0C\r \x{A0}\x{1680}\x{2000}-\x{200A}\x{2028}\x{2029}\x{202F}\x{205F}\x{3000}\x{FEFF}";

/// Whether JavaScript would trim this character.
#[must_use]
pub(super) fn is_js_space(c: char) -> bool {
    matches!(c, '\t' | '\n' | '\u{B}' | '\u{C}' | '\r' | ' ' | '\u{A0}' | '\u{1680}' | '\u{2000}'..='\u{200A}' | '\u{2028}' | '\u{2029}' | '\u{202F}' | '\u{205F}' | '\u{3000}' | '\u{FEFF}')
}

/// `s.trim()` as JavaScript does it.
#[must_use]
pub(super) fn js_trim(s: &str) -> &str {
    s.trim_matches(is_js_space)
}

/// Runs of space made one space (`s.replace(/\s+/g, " ")`).
#[must_use]
pub(super) fn collapse_space(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_run = false;
    for c in s.chars() {
        if is_js_space(c) {
            if !in_run {
                out.push(' ');
            }
            in_run = true;
        } else {
            out.push(c);
            in_run = false;
        }
    }
    out
}
