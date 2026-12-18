//! kun's names (`GET /api/machine/words`), cached in `<kun home>/machine/words.json`. A session never waits for the network:
//! it reads this file, and when the file is older than six hours it asks for a new one behind it. A 404 (kun without the
//! route), a missing token, no network or a damaged answer is silent and leaves the old file. Names of people and clients
//! are private: the file is written 0600, and nothing here logs a name, an answer or a server's body.

use std::{
    io::Write as _,
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};

use super::lexicon::{Kind, Name};
use crate::network::api::{Api, ApiError, HttpApi, get_json};

/// The file's name inside the machine folder.
pub const FILE: &str = "words.json";
/// A file older than this is asked for again.
pub const STALE_SECS: u64 = 6 * 3600;
/// After an attempt, no other one for this long, whether it worked or not: a standing 404 costs one request in ten minutes.
const RETRY_SECS: u64 = 600;
const MAX_WORDS: usize = 2000;
const MAX_LEN: usize = 60;
const MAX_ALSO: usize = 8;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct RawWord {
    pub w: String,
    pub kind: String,
    pub also: Vec<String>,
}

/// The answer, and the file: the answer plus the second it was fetched.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct WordsFile {
    pub words: Vec<RawWord>,
    pub at: Option<String>,
    pub fetched: u64,
}

#[must_use]
pub fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

fn clean(s: &str) -> Option<String> {
    let t: String = s.chars().filter(|c| !c.is_control()).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ");
    (!t.is_empty() && t.chars().count() <= MAX_LEN).then_some(t)
}

/// The names of a file: cleaned, capped, in the file's order.
#[must_use]
pub fn names_of(file: &WordsFile) -> Vec<Name> {
    file.words
        .iter()
        .filter_map(|r| {
            let also = r.also.iter().filter_map(|a| clean(a)).take(MAX_ALSO).collect();
            Some(Name { w: clean(&r.w)?, kind: Kind::parse(&r.kind), also })
        })
        .take(MAX_WORDS)
        .collect()
}

/// The cached file; missing or damaged gives `None`.
#[must_use]
pub fn read(machine: &Path) -> Option<WordsFile> {
    serde_json::from_str(&std::fs::read_to_string(machine.join(FILE)).ok()?).ok()
}

/// Writes `bytes` beside `file` and moves them into place, readable by the owner alone.
///
/// # Errors
/// Any disk failure.
pub fn write_private(file: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let parent = file.parent().ok_or_else(|| std::io::Error::other("no folder"))?;
    std::fs::create_dir_all(parent)?;
    let tmp = file.with_extension("tmp");
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
    let done = opts.open(&tmp).and_then(|mut f| f.write_all(bytes).and_then(|()| f.sync_all())).and_then(|()| std::fs::rename(&tmp, file));
    if done.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    done
}

/// Whether the cache at `machine` needs a new answer at `now`.
#[must_use]
pub fn is_stale(machine: &Path, now: u64) -> bool {
    read(machine).is_none_or(|f| now.saturating_sub(f.fetched) >= STALE_SECS)
}

/// One request: asks kun and, when the answer is usable, replaces the cache. Never says why it did not.
/// Whether a new file was stored.
pub async fn fetch_into(api: &impl Api, machine: &Path, now: u64) -> bool {
    let mut file = match get_json::<WordsFile>(api, "/api/machine/words").await {
        Ok(f) => f,
        Err(e) => {
            if let ApiError::Status { status, .. } = e {
                tracing::debug!("voice words: kun answered {status}");
            }
            return false;
        }
    };
    file.words.truncate(MAX_WORDS);
    file.fetched = now;
    serde_json::to_vec(&file).is_ok_and(|bytes| write_private(&machine.join(FILE), &bytes).is_ok())
}

static LAST_TRY: AtomicU64 = AtomicU64::new(0);

/// Starts a refresh behind the caller when the cache is stale and none was tried lately. Does nothing without a runtime
/// (the eval, a plain test), so the pure paths stay pure.
pub fn refresh_if_stale(machine: &Path, now: u64) {
    if !is_stale(machine, now) {
        return;
    }
    let last = LAST_TRY.load(Ordering::Acquire);
    if now.saturating_sub(last) < RETRY_SECS || LAST_TRY.compare_exchange(last, now, Ordering::AcqRel, Ordering::Acquire).is_err() {
        return;
    }
    let Ok(rt) = tokio::runtime::Handle::try_current() else { return };
    let machine = machine.to_path_buf();
    rt.spawn(async move {
        if let Ok(api) = HttpApi::from_process() {
            let _ = fetch_into(&api, &machine, now).await;
        }
    });
}

#[cfg(test)]
#[path = "lexicon_cache_test.rs"]
mod tests;
