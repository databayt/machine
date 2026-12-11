//! What a Windows launch learns from the update the last run staged (databayt/machine#143).
//!
//! The Windows update lives in memory until the app quits, so a crash, a kill or a failed installer left
//! no trace: the person stayed on the old build and nothing said why. `staged.json` is that trace:
//! written when the update is downloaded (`attempted: false`) and again as the exit installer starts
//! (`attempted: true`). The next launch reads it once, deletes it, and acts on [`outcome`].

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::last_error::has_reached;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Staged {
    pub version: String,
    /// True once the exit installer was started for this version.
    pub attempted: bool,
}

/// What this launch does about the file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Outcome {
    /// No file: nothing was staged.
    Nothing,
    /// The running version is the staged one (or newer): the update landed.
    Landed,
    /// The installer started and the old version is still here: record a failure.
    InstallerDidNotFinish(String),
    /// The app ended before the installer started: stage again now, not after the usual wait.
    StageNow,
}

/// Pure: `current` is the running version, `staged` what the last run left.
#[must_use]
pub(super) fn outcome(current: &str, staged: Option<&Staged>) -> Outcome {
    match staged {
        None => Outcome::Nothing,
        Some(s) if has_reached(current, &s.version) => Outcome::Landed,
        Some(s) if s.attempted => Outcome::InstallerDidNotFinish(s.version.clone()),
        Some(_) => Outcome::StageNow,
    }
}

fn path() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join("org.databayt.machine").join("staged.json"))
}

pub(super) fn write_at(path: &Path, version: &str, attempted: bool) {
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let text = serde_json::to_string(&Staged { version: version.to_owned(), attempted }).unwrap_or_default();
    if let Err(e) = std::fs::write(path, text) {
        tracing::warn!("staged update file: {e}");
    }
}

/// Reads the file at `path` and deletes it.
pub(super) fn take_at(path: &Path) -> Option<Staged> {
    let staged = serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok();
    let _ = std::fs::remove_file(path);
    staged
}

/// Remembers the update staged this run (Windows).
#[cfg_attr(not(windows), allow(dead_code))]
pub(super) fn write(version: &str, attempted: bool) {
    if let Some(p) = path() {
        write_at(&p, version, attempted);
    }
}

/// On launch: reads and deletes the file, records a failure the last run left, and says whether the first
/// background pass should run at once instead of after its usual wait.
#[must_use]
pub(super) fn on_launch() -> bool {
    let Some(p) = path() else { return false };
    let staged = take_at(&p);
    match outcome(env!("CARGO_PKG_VERSION"), staged.as_ref()) {
        Outcome::InstallerDidNotFinish(v) => {
            // A failure the install itself already recorded for this version keeps its own message.
            if super::last_error::read().is_none_or(|e| e.version != v) {
                super::last_error::record(&v, super::last_error::Stage::ExitInstall, "the installer did not complete");
            }
            false
        }
        Outcome::StageNow => true,
        Outcome::Nothing | Outcome::Landed => false,
    }
}

#[cfg(test)]
#[path = "staged_file_test.rs"]
mod tests;
