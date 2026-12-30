//! The proposed tasks inside a meeting's note. The note is the only record: a task still to be filed is an open `- [ ]` line
//! of the section `summary.rs` writes, and a filed one carries its issue's address. Pure.

/// Where the address of a filed task starts.
const ISSUES: &str = "https://github.com/databayt/";
/// The headings `summary.rs` writes.
const HEADINGS: [&str; 2] = ["### Proposed tasks", "### المهام المقترحة"];
/// The most tasks one list shows.
const MAX: usize = 20;

/// One task nobody filed yet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Agreed {
    /// Its whole line in the note.
    pub line: String,
    pub text: String,
    pub who: String,
}

/// `text (mm:ss)` without the time.
fn untimed(s: &str) -> &str {
    s.rsplit_once(" (")
        .filter(|(_, t)| t.strip_suffix(')').is_some_and(|t| t.contains(':') && t.chars().all(|c| c.is_ascii_digit() || c == ':')))
        .map_or(s, |(text, _)| text)
        .trim()
}

/// The tasks of the note that have no issue yet, in order.
pub(super) fn open(note: &str) -> Vec<Agreed> {
    let mut inside = false;
    let mut out = Vec::new();
    for line in note.lines() {
        if line.starts_with('#') {
            inside = HEADINGS.contains(&line.trim_end());
            continue;
        }
        let Some(rest) = line.strip_prefix("- [ ] ").filter(|r| inside && !r.contains(ISSUES)) else { continue };
        let (who, text) = rest.strip_prefix("**").and_then(|r| r.split_once("**:")).unwrap_or(("", rest));
        let text = untimed(text);
        if !text.is_empty() {
            out.push(Agreed { line: line.to_owned(), text: text.to_owned(), who: who.trim().to_owned() });
        }
    }
    out.truncate(MAX);
    out
}

/// The note with the issue's address after `line`; `None` when that line is no longer there.
pub(super) fn mark(note: &str, line: &str, url: &str) -> Option<String> {
    if !url.starts_with(ISSUES) || !line.starts_with("- [ ] ") {
        return None;
    }
    let mut done = false;
    let out: Vec<String> = note
        .split('\n')
        .map(|l| {
            if done || l.trim_end_matches('\r') != line {
                return l.to_owned();
            }
            done = true;
            format!("{line} → {url}")
        })
        .collect();
    done.then(|| out.join("\n"))
}

#[cfg(test)]
#[path = "agreed_test.rs"]
mod tests;
