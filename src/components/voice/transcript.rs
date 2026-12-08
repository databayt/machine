/// The hint the page passes: `ar`, `en`, or `auto`.
#[must_use]
pub fn parse_hint(raw: Option<&str>) -> Option<&'static str> {
    match raw.map(str::trim) {
        Some("ar") => Some("ar"),
        Some("en") => Some("en"),
        _ => None,
    }
}

/// Languages we accept as-is from auto-detection; anything else is re-run with the page's
/// hint (short Arabic is often mis-detected as Persian or Urdu).
#[must_use]
pub fn needs_rerun(detected: &str, hint: Option<&str>) -> bool {
    hint.is_some_and(|h| detected != h && detected != "ar" && detected != "en")
}

/// Tidies whisper output: trims, collapses whitespace, drops the bracketed non-speech tags
/// whisper emits for silence and noise (`[BLANK_AUDIO]`, `(music)`).
#[must_use]
pub fn clean_transcript(raw: &str) -> String {
    let mut out = String::new();
    let mut depth = 0u32;
    for c in raw.chars() {
        match c {
            '[' | '(' => depth += 1,
            ']' | ')' if depth > 0 => depth -= 1,
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}
