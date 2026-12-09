use std::{collections::HashMap, fs, io::Write as _, path::{Path, PathBuf}};

use sha2::{Digest, Sha256};

use super::{
    GateError,
    entries::{Entry, Folded, Line, MAX_ASSUMPTION, MAX_ASSUMPTIONS, MAX_RAW, Stages, valid_outcome},
};

/// The ledger file in a machine folder.
#[must_use]
pub fn path_in(machine: &Path) -> PathBuf {
    machine.join("prompts.jsonl")
}

/// Folds entries by id, in the order each prompt was first recorded.
#[must_use]
pub fn fold(entries: impl IntoIterator<Item = Entry>) -> Vec<Folded> {
    let mut order: Vec<Folded> = Vec::new();
    let mut at: HashMap<String, usize> = HashMap::new();
    for entry in entries {
        match entry {
            Entry::Line(line) => {
                if at.contains_key(&line.id) {
                    continue; // a prompt is recorded once
                }
                at.insert(line.id.clone(), order.len());
                order.push(Folded { line: Line { synced: false, ..line }, rev: 0, rejected: false });
            }
            Entry::Finish { id, outcome, ms, session_id, .. } => {
                if let Some(f) = at.get(&id).and_then(|i| order.get_mut(*i)) {
                    f.line.outcome = outcome;
                    f.line.ms = ms;
                    if session_id.is_some() {
                        f.line.session_id = session_id;
                    }
                    f.rev += 1;
                    f.line.synced = f.rejected;
                }
            }
            // learn-prompts reads these; the fold (and so the upload) has no use for them.
            Entry::Reject { .. } | Entry::Edit { .. } => {}
            Entry::Synced { id, rev, result, .. } => {
                if let Some(f) = at.get(&id).and_then(|i| order.get_mut(*i)) {
                    if result == "rejected" {
                        f.rejected = true;
                        f.line.synced = true;
                    } else if rev == f.rev {
                        f.line.synced = true;
                    }
                }
            }
        }
    }
    order
}

/// Reads every parseable line of the ledger; a damaged line is skipped.
#[must_use]
pub fn read_entries(path: &Path) -> Vec<Entry> {
    fs::read_to_string(path)
        .unwrap_or_default()
        .lines()
        .filter_map(|l| serde_json::from_str::<Entry>(l).ok())
        .collect()
}

/// The ledger, folded.
#[must_use]
pub fn load(path: &Path) -> Vec<Folded> {
    fold(read_entries(path))
}

/// Appends one entry (and a newline) in a single write.
///
/// # Errors
/// On a filesystem failure.
pub fn append(path: &Path, entry: &Entry) -> Result<(), GateError> {
    let line = serde_json::to_string(entry).map_err(|e| GateError::Io(e.to_string()))?;
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| GateError::Io(format!("{}: {e}", dir.display())))?;
    }
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| GateError::Io(format!("{}: {e}", path.display())))?;
    file.write_all(format!("{line}\n").as_bytes())
        .map_err(|e| GateError::Io(format!("{}: {e}", path.display())))
}

/// `sha256(author "\n" ts "\n" raw)` as lowercase hex: the hub's identity for a prompt.
#[must_use]
pub fn hash_of(author: &str, ts: &str, raw: &str) -> String {
    let mut h = Sha256::new();
    h.update(author.as_bytes());
    h.update(b"\n");
    h.update(ts.as_bytes());
    h.update(b"\n");
    h.update(raw.as_bytes());
    h.finalize().iter().fold(String::with_capacity(64), |mut s, b| {
        use std::fmt::Write as _;
        let _ = write!(s, "{b:02x}");
        s
    })
}

/// Shortens `s` to at most `max` bytes, on a character boundary.
fn cut(s: &mut String, max: usize) {
    if s.len() > max {
        let mut at = max;
        while !s.is_char_boundary(at) {
            at -= 1;
        }
        s.truncate(at);
    }
}

/// Checks a line from the page and completes it: the time and the hash are Rust's, the sync flag is false.
///
/// # Errors
/// On an empty or oversized prompt, a bad id, source or outcome.
pub fn complete(mut line: Line, author: &str, ts: String) -> Result<Line, GateError> {
    let id_ok = !line.id.is_empty()
        && line.id.len() <= 80
        && line.id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    if !id_ok {
        return Err(GateError::Invalid("the prompt id is invalid"));
    }
    if line.raw.trim().is_empty() || line.raw.len() > MAX_RAW {
        return Err(GateError::Invalid("a prompt is 1 to 20000 bytes"));
    }
    if !matches!(line.source.as_str(), "typed" | "voice") {
        return Err(GateError::Invalid("the source is typed or voice"));
    }
    if !valid_outcome(&line.outcome) {
        "pending".clone_into(&mut line.outcome);
    }
    cut(&mut line.corrected, MAX_RAW);
    cut(&mut line.enhanced, MAX_RAW * 2);
    line.assumptions.truncate(MAX_ASSUMPTIONS);
    for a in &mut line.assumptions {
        cut(a, MAX_ASSUMPTION);
    }
    line.stages = line.stages.take().map(Stages::clamped);
    line.hash = hash_of(author, &ts, &line.raw);
    line.ts = ts;
    line.synced = false;
    Ok(line)
}
