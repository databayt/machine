//! The pairs the person taught (a correction made to a dictation before sending, learned by kun into `gate-vocab.json`
//! `dictionary` once seen twice) and the ones they removed in Settings. The nightly learn step rewrites the file and would
//! bring a removed pair back, so removals live in `<kun home>/machine/words-removed.json`, which the lexicon subtracts.

use std::{collections::HashSet, path::Path};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{
    lexicon::{Lexicon, Pair},
    lexicon_cache::write_private,
};

/// The file's name inside the machine folder.
pub const FILE: &str = "words-removed.json";
const MAX_LEN: usize = 60;
const MAX_REMOVED: usize = 5000;

/// One taught pair, as Settings lists it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub struct LearnedPair {
    /// What the speech model wrote.
    pub heard: String,
    /// What the person wanted.
    pub written: String,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct Removed {
    removed: Vec<LearnedPair>,
}

fn read_all(machine: &Path) -> Vec<LearnedPair> {
    let raw = std::fs::read_to_string(machine.join(FILE)).unwrap_or_default();
    serde_json::from_str::<Removed>(&raw).map(|r| r.removed).unwrap_or_default()
}

/// The removed pairs; a missing or damaged file removes nothing.
#[must_use]
pub fn read_removed(machine: &Path) -> HashSet<Pair> {
    read_all(machine).into_iter().map(|p| Pair { heard: p.heard, written: p.written }).collect()
}

/// Remembers that this pair must not come back.
///
/// # Errors
/// An empty or too long word, or a disk failure.
pub fn remove(machine: &Path, heard: &str, written: &str) -> Result<(), &'static str> {
    let ok = |s: &str| !s.trim().is_empty() && s.chars().count() <= MAX_LEN;
    if !ok(heard) || !ok(written) {
        return Err("a pair is a word and its spelling");
    }
    let mut all = read_all(machine);
    let pair = LearnedPair { heard: heard.to_owned(), written: written.to_owned() };
    if !all.contains(&pair) {
        all.push(pair);
    }
    if all.len() > MAX_REMOVED {
        all.drain(..all.len() - MAX_REMOVED);
    }
    let bytes = serde_json::to_vec(&Removed { removed: all }).map_err(|_| "could not save")?;
    write_private(&machine.join(FILE), &bytes).map_err(|_| "could not save")
}

/// The pairs in use, for the card.
#[must_use]
pub fn learned(lex: &Lexicon) -> Vec<LearnedPair> {
    lex.learned.iter().map(|p| LearnedPair { heard: p.heard.clone(), written: p.written.clone() }).collect()
}

#[cfg(test)]
#[path = "lexicon_pairs_test.rs"]
mod tests;
