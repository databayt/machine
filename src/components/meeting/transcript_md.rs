//! The transcript as Markdown for the meeting's note: sorted, one line per paragraph, and cut to fit the note.

use super::transcript_types::{Appended, Line};

/// The section's heading in the note's language.
#[must_use]
pub(super) fn heading(lang: &str) -> &'static str {
    if lang == "ar" {
        "## النص"
    } else {
        "## Transcript"
    }
}

/// `mm:ss`, or `h:mm:ss` from the first hour.
#[must_use]
pub(super) fn clock(ms: u32) -> String {
    let s = ms / 1000;
    let (h, m, s) = (s / 3600, s / 60 % 60, s % 60);
    if h > 0 {
        format!("{h}:{m:02}:{s:02}")
    } else {
        format!("{m:02}:{s:02}")
    }
}

/// A name as one safe word group: no control characters, no emphasis marks, single spaces; the track when nothing is left.
fn name_of(l: &Line) -> String {
    let clean = |s: &str| {
        s.chars()
            .filter(|c| *c != '*')
            .map(|c| if c.is_control() { ' ' } else { c })
            .collect::<String>()
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
    };
    let n = clean(&l.name);
    if n.is_empty() { clean(&l.track) } else { n }
}

/// `**Name** (mm:ss): text`; `None` for a line with no words.
#[must_use]
pub(super) fn line_md(l: &Line) -> Option<String> {
    let text = l.text.split_whitespace().collect::<Vec<_>>().join(" ");
    (!text.is_empty()).then(|| format!("**{}** ({}): {text}", name_of(l), clock(l.at_ms)))
}

/// The bytes a line adds to a note (its paragraph and the break after it).
#[must_use]
pub(super) fn line_bytes(l: &Line) -> usize {
    line_md(l).map_or(0, |s| s.len() + 2)
}

/// `existing` with the transcript's section after it: lines in time order (the order they arrived in when two share
/// a moment), as many as fit in `max` bytes. When not even the heading fits, `existing` comes back as it was.
#[must_use]
pub(super) fn append(existing: &str, lines: &[Line], lang: &str, max: usize) -> Appended {
    let mut sorted: Vec<&Line> = lines.iter().collect();
    sorted.sort_by_key(|l| l.at_ms);
    let paragraphs: Vec<String> = sorted.iter().filter_map(|l| line_md(l)).collect();
    let total = u32::try_from(paragraphs.len()).unwrap_or(u32::MAX);
    let head = existing.trim_end();
    let mut body = if head.is_empty() {
        String::new()
    } else {
        format!("{head}\n\n")
    };
    body.push_str(heading(lang));
    body.push('\n');
    let mut kept = 0_u32;
    for p in &paragraphs {
        // the paragraph, its blank line before it and the final newline
        if body.len() + p.len() + 3 > max {
            break;
        }
        body.push('\n');
        body.push_str(p);
        body.push('\n');
        kept += 1;
    }
    if kept == 0 && total > 0 || body.len() > max {
        return Appended {
            body: existing.to_owned(),
            kept: 0,
            total,
        };
    }
    Appended { body, kept, total }
}

#[cfg(test)]
#[path = "transcript_md_test.rs"]
mod tests;
