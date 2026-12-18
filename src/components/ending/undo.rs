//! The files a run changed: how much, what exactly, and putting them back. An edit is taken back line by line and only where
//! the file still says what the run wrote, so nobody else's later change is ever lost. All files go back, or none.

use std::path::{Path, PathBuf};

use super::{
    config::{DIFF_MAX, KEEP_BYTES},
    types::{EndingError, FileChange},
};
use crate::driver::{Did, Edit, Hunk};

/// A run's edits in order, with a bound on what is kept of them.
#[derive(Debug, Default)]
pub(super) struct Edits {
    all: Vec<Edit>,
    bytes: usize,
}

fn size(did: &Did) -> usize {
    match did {
        Did::Made(text) => text.len(),
        Did::Changed(hunks) => hunks.iter().flat_map(|h| &h.lines).map(String::len).sum(),
        Did::Unknown => 0,
    }
}

impl Edits {
    pub(super) fn push(&mut self, edit: &Edit) {
        self.bytes += size(&edit.did);
        // Past the bound only the name is kept: the counts stop there, and nothing can be undone.
        let did = if self.bytes > KEEP_BYTES { Did::Unknown } else { edit.did.clone() };
        self.all.push(Edit { path: edit.path.clone(), did });
    }

    fn of<'a>(&'a self, path: &'a str) -> impl DoubleEndedIterator<Item = &'a Did> {
        self.all.iter().filter(move |e| e.path == path).map(|e| &e.did)
    }

    /// One file's row: its counts are the sum of its edits.
    pub(super) fn change(&self, path: &str) -> FileChange {
        let mut c = FileChange { name: Path::new(path).file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), path: path.to_owned(), added: 0, removed: 0, made: false };
        for did in self.of(path) {
            match did {
                Did::Made(text) => {
                    c.made = true;
                    c.added += text.lines().count();
                }
                Did::Changed(hunks) => {
                    for line in hunks.iter().flat_map(|h| &h.lines) {
                        c.added += usize::from(line.starts_with('+'));
                        c.removed += usize::from(line.starts_with('-'));
                    }
                }
                Did::Unknown => {}
            }
        }
        c
    }

    /// What changed in one file, edit after edit, its credentials taken out.
    pub(super) fn diff(&self, path: &str) -> String {
        let mut out: Vec<String> = Vec::new();
        for did in self.of(path) {
            match did {
                Did::Made(text) => out.extend(text.lines().map(|l| format!("+{l}"))),
                Did::Changed(hunks) => {
                    for h in hunks {
                        out.push(format!("@@ {} @@", h.start));
                        out.extend(h.lines.iter().cloned());
                    }
                }
                Did::Unknown => {}
            }
        }
        // Redacted whole, then cut: half a key no longer looks like one.
        let (clean, _) = crate::gate::redact::redact(&out.join("\n"));
        clean.chars().take(DIFF_MAX).collect()
    }

    /// Whether every one of `paths` has edits, and each says what it did. Other agents report a file without its lines.
    pub(super) fn can_undo(&self, paths: &[String]) -> bool {
        !paths.is_empty() && paths.iter().all(|p| self.of(p).next().is_some() && self.of(p).all(|d| *d != Did::Unknown))
    }

    /// Puts `paths` back as they were before the run. Nothing is written unless all of them can be. Blocking.
    pub(super) fn undo(&self, paths: &[String]) -> Result<(), EndingError> {
        let mut plan: Vec<(PathBuf, Was)> = Vec::new();
        for path in paths {
            let changed = || EndingError::Changed(self.change(path).name);
            let now = std::fs::read_to_string(path).map_err(|_| changed())?;
            plan.push((PathBuf::from(path), before(&now, self.of(path)).ok_or_else(changed)?));
        }
        for (path, text) in plan {
            match text {
                Was::Text(text) => std::fs::write(&path, text),
                Was::Absent => std::fs::remove_file(&path),
            }
            .map_err(|e| EndingError::Failed(format!("{}: {e}", path.display())))?;
        }
        Ok(())
    }
}

/// A file before a run.
enum Was {
    /// The run made it.
    Absent,
    Text(String),
}

/// The file before these edits; none when it does not say what they wrote. Pure.
fn before<'a>(now: &str, edits: impl DoubleEndedIterator<Item = &'a Did>) -> Option<Was> {
    // The tool speaks in `\n` whatever the file uses.
    let crlf = now.contains("\r\n");
    let body = now.strip_prefix('\u{feff}').unwrap_or(now);
    let mut text = if crlf { body.replace("\r\n", "\n") } else { body.to_owned() };
    for did in edits.rev() {
        match did {
            Did::Made(made) => return (text == made.replace("\r\n", "\n")).then_some(Was::Absent),
            Did::Changed(hunks) => text = reverse(&text, hunks)?,
            Did::Unknown => return None,
        }
    }
    let text = if crlf { text.replace('\n', "\r\n") } else { text };
    Some(Was::Text(if body.len() == now.len() { text } else { format!("\u{feff}{text}") }))
}

/// Takes one edit's hunks out of `text`; none when a line is not where the edit left it. Pure.
pub(super) fn reverse(text: &str, hunks: &[Hunk]) -> Option<String> {
    let mut lines: Vec<&str> = text.split('\n').collect();
    for h in hunks.iter().rev() {
        let side = |sign: char| h.lines.iter().filter_map(move |l| l.strip_prefix(sign).or_else(|| l.strip_prefix(' '))).collect::<Vec<_>>();
        let (new, old) = (side('+'), side('-'));
        // A hunk that left no line of its own names the line before it.
        let at = if new.is_empty() { h.start } else { h.start.checked_sub(1)? };
        let end = at + new.len();
        if lines.get(at..end)? != new.as_slice() {
            return None;
        }
        lines.splice(at..end, old);
        // `\ No newline at end of file` follows the line it speaks of.
        let bare: Vec<char> = h.lines.windows(2).filter(|w| w[1].starts_with('\\')).filter_map(|w| w[0].chars().next()).collect();
        match bare.as_slice() {
            ['-'] if lines.last() == Some(&"") => {
                lines.pop();
            }
            ['+'] => lines.push(""),
            _ => {}
        }
    }
    Some(lines.join("\n"))
}

#[cfg(test)]
#[path = "undo_test.rs"]
mod tests;
