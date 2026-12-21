//! What the person corrected on the line under the box: this sentence belongs to that department. Kept on this computer only,
//! in `~/.kun/machine/moves.jsonl`, never in the ledger the hub reads. It holds for that message, word for word: a longer one
//! that has the same words inside it is read as before.

use std::{
    fs,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};

use super::{refs::split_references, types::GateError};
use crate::intent::{fold::words_of, read::Taught};

/// The newest this many are kept.
const KEEP: usize = 200;
/// The longest sentence worth remembering whole (bytes): a longer one is never typed the same way twice.
const MAX_TEXT: usize = 400;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Move {
    text: String,
    from: String,
    to: String,
}

/// `<machine folder>/moves.jsonl`.
#[must_use]
pub(crate) fn path_in(machine: &Path) -> PathBuf {
    machine.join("moves.jsonl")
}

fn dept_ok(d: &str) -> bool {
    !d.is_empty() && d.len() <= 40 && d.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// A correction worth keeping. One word is not: "hello" sent to Sales once says nothing about the next hello. Pure.
///
/// # Errors
/// A sentence of one word or over the limit, or a department that is not a name.
pub(super) fn moved(text: &str, from: &str, to: &str) -> Result<Move, GateError> {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if !text.contains(' ') || text.len() > MAX_TEXT {
        return Err(GateError::Invalid("a correction is a sentence of two words to 400 bytes"));
    }
    if !dept_ok(from) || !dept_ok(to) {
        return Err(GateError::Invalid("the department is invalid"));
    }
    Ok(Move { text, from: from.to_owned(), to: to.to_owned() })
}

fn read(path: &Path) -> Vec<Move> {
    fs::read_to_string(path).unwrap_or_default().lines().filter_map(|l| serde_json::from_str(l).ok()).collect()
}

/// Keeps one correction. The last word on a sentence stands: moved back, it is as if nothing had been said. Blocking.
///
/// # Errors
/// When the file cannot be written.
pub(super) fn keep(path: &Path, new: Move) -> Result<(), GateError> {
    let io = |e: std::io::Error| GateError::Io(e.to_string());
    let mut all = read(path);
    let first = all.iter().find(|m| m.text == new.text).map(|m| m.from.clone());
    all.retain(|m| m.text != new.text);
    let new = Move { from: first.unwrap_or(new.from), ..new };
    if new.from != new.to {
        all.push(new);
    }
    let from = all.len().saturating_sub(KEEP);
    let body: String = all[from..].iter().filter_map(|m| serde_json::to_string(m).ok()).map(|l| l + "\n").collect();
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(io)?;
    }
    let tmp = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&tmp, body).map_err(io)?;
    fs::rename(&tmp, path).map_err(io)
}

/// Every message this person moved, folded, with the department it belongs to.
#[must_use]
pub(crate) fn taught(path: &Path) -> Taught {
    read(path).into_iter().map(|m| (words_of(&m.text), m.to)).filter(|(w, _)| !w.is_empty()).collect()
}

/// Where the person said `text` belongs, when they moved this very message before. Blocking.
#[must_use]
pub(crate) fn home_of(text: &str) -> Option<String> {
    let body = split_references(text).map_or_else(|| text.to_owned(), |r| r.body);
    taught(&path_in(&crate::pack::machine_dir().ok()?)).remove(&words_of(&body))
}

#[cfg(test)]
#[path = "moves_test.rs"]
mod tests;
