//! The vocabulary the gate learns from: `~/.kun/gate-vocab.json`, written by another agent.
//!
//! It may be missing or half-written; then the gate runs on empty defaults. The parsed file is cached
//! and re-read when its modification time changes.

use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::SystemTime,
};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Phrase {
    pub phrase: String,
    pub dept: String,
    pub weight: f64,
    pub count: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Misroute {
    pub phrase: String,
    pub from: String,
    pub to: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Intent {
    pub text: String,
    pub dept: String,
    pub count: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Vocab {
    pub version: u32,
    pub dictionary: BTreeMap<String, String>,
    pub phrases: Vec<Phrase>,
    pub misroutes: Vec<Misroute>,
    pub intents: Vec<Intent>,
    pub hotwords: Vec<String>,
}

impl Default for Vocab {
    fn default() -> Self {
        Self {
            version: 1,
            dictionary: BTreeMap::new(),
            phrases: Vec::new(),
            misroutes: Vec::new(),
            intents: Vec::new(),
            hotwords: Vec::new(),
        }
    }
}

/// `<kun home>/gate-vocab.json`: beside the machine folder (`~/.kun/machine` → `~/.kun`).
#[must_use]
pub fn path_beside(machine: &Path) -> PathBuf {
    machine.parent().unwrap_or(machine).join("gate-vocab.json")
}

/// Parses the file; missing or damaged gives the empty defaults. A learned fix for a word that is spelled right is dropped:
/// it would put another word in the request ("reads" as "ready").
#[must_use]
pub fn read(path: &Path) -> Vocab {
    let mut vocab: Vocab = fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).map_err(|e| tracing::warn!("gate vocab: {e}")).ok())
        .unwrap_or_default();
    vocab.dictionary.retain(|typo, _| !crate::spell::is_real(typo));
    vocab
}

type Cached = Option<(PathBuf, Option<SystemTime>, Vocab)>;
static CACHE: Mutex<Cached> = Mutex::new(None);

/// The vocabulary at `path`, re-read only when the file's modification time (or its existence) changed.
#[must_use]
pub fn cached(path: &Path) -> Vocab {
    let mtime = fs::metadata(path).and_then(|m| m.modified()).ok();
    let mut cache = CACHE.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    if let Some((p, t, v)) = cache.as_ref()
        && p == path
        && *t == mtime
    {
        return v.clone();
    }
    let vocab = read(path);
    *cache = Some((path.to_path_buf(), mtime, vocab.clone()));
    vocab
}
