//! A pack's formula as five headed sections, its `{{slot}}` placeholders, and whether a text is too loose to route.
//!
//! The page's `parseFormula`, `slotNames`, `unfilled` and `isLoose` (gate/pure.ts), equal to them case by case in
//! `formula.fixture.json`.

use crate::intent::{fold::{is_js_space, js_trim, js_words}, read::PROBE_MIN_WORDS};

/// A formula cut at its `## ` headings: the five heads and their bodies.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sections {
    pub heads: Vec<String>,
    pub bodies: Vec<String>,
}

/// `/^##\s+(.+?)\s*$/` on one line: the heading text, or None.
fn heading(line: &str) -> Option<String> {
    let rest = line.strip_prefix("##")?;
    let max = rest.len() - rest.trim_start_matches(is_js_space).len();
    if max == 0 {
        return None;
    }
    // `\s+` is greedy and gives back what `.+?` needs; try the longest first.
    let mut cuts: Vec<usize> = rest[..max].char_indices().map(|(i, c)| i + c.len_utf8()).collect();
    cuts.reverse();
    for k in cuts {
        let t = &rest[k..];
        let end = js_trim(t).len() + t.len() - t.trim_start_matches(is_js_space).len();
        let head = if end == 0 { t.chars().next().map(|c| &t[..c.len_utf8()]) } else { Some(&t[..end]) };
        // `.` does not match a line end.
        if let Some(h) = head.filter(|h| !h.chars().any(|c| matches!(c, '\n' | '\r' | '\u{2028}' | '\u{2029}'))) {
            return Some(h.to_owned());
        }
    }
    None
}

/// A pack's formula as five headed sections, or None when it is not the five-section shape.
#[must_use]
pub fn parse_formula(src: &str) -> Option<Sections> {
    if js_trim(src).is_empty() {
        return None;
    }
    let (mut heads, mut bodies): (Vec<String>, Vec<String>) = (Vec::new(), Vec::new());
    for line in src.split('\n') {
        if let Some(h) = heading(line) {
            heads.push(h);
            bodies.push(String::new());
        } else if let Some(last) = bodies.last_mut() {
            if !last.is_empty() {
                last.push('\n');
            }
            last.push_str(line);
        }
    }
    (heads.len() == 5).then(|| Sections { heads, bodies: bodies.iter().map(|b| js_trim(b).to_owned()).collect() })
}

/// The `{{ slot }}` placeholders of a text as (start, end, name): `/\{\{\s*([^}]*?)\s*\}\}/g`.
fn slots_in(src: &str) -> Vec<(usize, usize, String)> {
    let mut out = Vec::new();
    let mut at = 0;
    while let Some(open) = src[at..].find("{{").map(|i| i + at) {
        let inner = open + 2;
        match src[inner..].find('}').map(|i| i + inner) {
            Some(close) if src[close..].starts_with("}}") => {
                out.push((open, close + 2, js_trim(&src[inner..close]).to_owned()));
                at = close + 2;
            }
            _ => at = open + 1,
        }
    }
    out
}

/// `{{slot}}` placeholders stay readable: `[slot]`.
#[must_use]
pub fn slot_names(src: &str) -> String {
    let mut out = String::new();
    let mut at = 0;
    for (start, end, name) in slots_in(src) {
        out.push_str(&src[at..start]);
        out.push('[');
        out.push_str(&name);
        out.push(']');
        at = end;
    }
    out.push_str(&src[at..]);
    out
}

/// The slot names of a text, once each, in the order they first appear.
#[must_use]
pub fn unfilled(src: &str) -> Vec<String> {
    let mut seen: Vec<String> = Vec::new();
    for (_, _, name) in slots_in(src) {
        if !name.is_empty() && !seen.contains(&name) {
            seen.push(name);
        }
    }
    seen
}

/// Fewer than `PROBE_MIN_WORDS` words, or no department: the text is too loose to route as it is.
#[must_use]
pub fn is_loose(corrected: &str, dept: Option<&str>) -> bool {
    is_short(corrected) || dept.is_none()
}

/// Fewer than `PROBE_MIN_WORDS` words: too little to route by, and nothing a rewrite could add to.
#[must_use]
pub fn is_short(text: &str) -> bool {
    js_words(text).count() < PROBE_MIN_WORDS
}
