//! The last update failure, kept on disk so the Health tab and the heartbeat can show it
//! (databayt/machine#143). Before this, a failed update only reached the log.
//!
//! One JSON file: `<data dir>/org.databayt.machine/update-error.json`. It is cleared when an install
//! succeeds, when a check finds nothing to do, and on launch once the running version has caught up
//! with the one that failed (the update landed some other way).

use std::{
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Where in the update the failure happened.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export, export_to = "health/types.ts")]
pub(super) enum Stage {
    /// Checking for the update or downloading it.
    Download,
    /// Installing it while the app ran.
    Install,
    /// The installer that runs when the app exits did not finish (Windows).
    ExitInstall,
}

/// What failed, for which version, and when.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "health/types.ts")]
pub(super) struct LastError {
    /// The version being installed.
    pub version: String,
    pub stage: Stage,
    pub message: String,
    /// Unix seconds.
    #[ts(type = "number")]
    pub at: u64,
}

fn path() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join("org.databayt.machine").join("update-error.json"))
}

fn secs_now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// Saves a failure to `path`, replacing any earlier one.
pub(super) fn record_at(path: &Path, version: &str, stage: Stage, message: &str, at: u64) {
    let e = LastError { version: version.to_owned(), stage, message: message.to_owned(), at };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let text = serde_json::to_string(&e).unwrap_or_default();
    if let Err(err) = std::fs::write(path, text) {
        tracing::warn!("update error file: {err}");
    }
}

/// The saved failure at `path`, if any (a damaged file counts as none).
pub(super) fn read_at(path: &Path) -> Option<LastError> {
    serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()
}

pub(super) fn clear_at(path: &Path) {
    let _ = std::fs::remove_file(path);
}

/// Saves that updating to `version` failed at `stage`.
pub(super) fn record(version: &str, stage: Stage, message: &str) {
    if let Some(p) = path() {
        record_at(&p, version, stage, message, secs_now());
    }
}

/// The last failure, if there is one.
#[must_use]
pub(super) fn read() -> Option<LastError> {
    read_at(&path()?)
}

/// Forgets the last failure (an install succeeded, or nothing is left to install).
pub(super) fn clear() {
    if let Some(p) = path() {
        clear_at(&p);
    }
}

/// Whether staging `version` again leaves `e` standing: its installer ran at exit and did not finish, so a new
/// download proves nothing. It goes when the version lands ([`clear_if_landed`]).
#[must_use]
pub(super) fn still_stands(e: &LastError, version: &str) -> bool {
    e.stage == Stage::ExitInstall && e.version == version
}

/// `version` was staged: forgets the last failure unless it still stands.
pub(super) fn clear_staged(version: &str) {
    if !read().is_some_and(|e| still_stands(&e, version)) {
        clear();
    }
}

/// `1.2.3` parts as numbers; a pre-release or build suffix is ignored, a missing part is 0.
fn parts(v: &str) -> [u64; 3] {
    let mut out = [0; 3];
    for (slot, piece) in out.iter_mut().zip(v.trim_start_matches('v').split('.')) {
        let digits: String = piece.chars().take_while(char::is_ascii_digit).collect();
        *slot = digits.parse().unwrap_or(0);
    }
    out
}

/// True when `current` is at least `target`: the update landed.
#[must_use]
pub(super) fn has_reached(current: &str, target: &str) -> bool {
    parts(current) >= parts(target)
}

/// On launch: drops a failure for a version this run already is (or passed).
pub(super) fn clear_if_landed() {
    let Some(p) = path() else { return };
    if read_at(&p).is_some_and(|e| has_reached(env!("CARGO_PKG_VERSION"), &e.version)) {
        clear_at(&p);
    }
}

#[cfg(test)]
#[path = "last_error_test.rs"]
mod tests;
