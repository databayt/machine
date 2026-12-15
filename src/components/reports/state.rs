//! Where the judge keeps its own files, all under `~/.claude/state/reports/`: the verdict log, the pause, the lock, the GitHub
//! throttle, and the work files kun's scripts write. Every function takes the folder, so a test points it at a temporary one.

use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[must_use]
pub fn dir_in(home: &Path) -> PathBuf {
    home.join(".claude/state/reports")
}

#[must_use]
pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// Who paused the judge, why, and when (ISO). While the file exists no verdict acts on its own.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "reports/types.ts")]
pub struct Pause {
    pub by: String,
    pub why: String,
    pub at: String,
}

fn pause_path(dir: &Path) -> PathBuf {
    dir.join("paused.json")
}

#[must_use]
pub fn pause_read(dir: &Path) -> Option<Pause> {
    serde_json::from_str(&fs::read_to_string(pause_path(dir)).ok()?).ok()
}

/// # Errors
/// Why the file could not be written.
pub fn pause_set(dir: &Path, pause: &Pause) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| format!("pause folder: {e}"))?;
    let text = serde_json::to_string_pretty(pause).map_err(|e| format!("pause: {e}"))?;
    fs::write(pause_path(dir), text).map_err(|e| format!("pause: {e}"))
}

/// # Errors
/// Why the file could not be removed (a file that is not there is fine).
pub fn pause_clear(dir: &Path) -> Result<(), String> {
    match fs::remove_file(pause_path(dir)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("pause: {e}")),
    }
}

// ---- the GitHub throttle -------------------------------------------------------------------------------

fn throttle_path(dir: &Path) -> PathBuf {
    dir.join("github-last")
}

/// Whether the GitHub search is due: never run, or at least `minutes` ago. A clock that went backwards counts as due.
#[must_use]
pub const fn github_due(last: Option<u64>, now: u64, minutes: u64) -> bool {
    match last {
        None => true,
        Some(l) => now < l || now - l >= minutes * 60,
    }
}

#[must_use]
pub fn github_last(dir: &Path) -> Option<u64> {
    fs::read_to_string(throttle_path(dir)).ok()?.trim().parse().ok()
}

pub fn github_stamp(dir: &Path, at: u64) {
    if fs::create_dir_all(dir).is_ok() {
        let _ = fs::write(throttle_path(dir), at.to_string());
    }
}
