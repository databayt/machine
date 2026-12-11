//! Reading `~/.kun/limits.json`.

use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};

/// A file older than this says nothing about now: the bar is hidden.
pub const STALE_SECS: f64 = 6.0 * 3600.0;

/// One usage window.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Window {
    /// How much of the window is used, 0 to 100.
    pub used_percentage: f64,
    /// When it resets, unix seconds.
    #[serde(default)]
    pub resets_at: Option<f64>,
}

/// The windows the statusline last saw.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Limits {
    /// When the statusline wrote it, unix seconds.
    pub updated_at: f64,
    #[serde(default)]
    pub five_hour: Option<Window>,
    #[serde(default)]
    pub seven_day: Option<Window>,
}

fn path() -> Option<PathBuf> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Some(PathBuf::from(p).join("limits.json")),
        _ => dirs::home_dir().map(|h| h.join(".kun/limits.json")),
    }
}

fn now() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64())
}

/// The file at `file`, as of `now` (unix seconds): `None` when it is missing, damaged, has no window or is stale.
#[must_use]
pub fn read_in(file: &Path, now: f64) -> Option<Limits> {
    let text = fs::read_to_string(file).ok()?;
    let limits: Limits = serde_json::from_str(&text).ok()?;
    if limits.five_hour.is_none() && limits.seven_day.is_none() {
        return None;
    }
    // A clock a little behind the writer's is not stale; only a file this much older is.
    (now - limits.updated_at <= STALE_SECS).then_some(limits)
}

/// `read_in` for the real file, now.
pub(super) fn current() -> Option<Limits> {
    read_in(&path()?, now())
}
