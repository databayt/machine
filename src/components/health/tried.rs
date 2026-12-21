//! One silent relaunch per version and day (databayt/machine#293). An install that does not take leaves the old
//! version running, which would download the update and relaunch again and again while the person is away.

use std::{
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};

const AGAIN_AFTER: Duration = Duration::from_hours(24);

#[derive(Debug, Serialize, Deserialize)]
struct Tried {
    version: String,
    at: u64,
}

fn path() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join("org.databayt.machine").join("relaunched.json"))
}

fn secs_now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// Whether the last relaunch in `text` was for `version`, less than a day before `now`.
#[must_use]
pub(super) fn tried_in(text: &str, version: &str, now: u64) -> bool {
    serde_json::from_str::<Tried>(text).is_ok_and(|t| t.version == version && now.saturating_sub(t.at) < AGAIN_AFTER.as_secs())
}

/// Whether a silent relaunch into `version` was already made today.
pub(super) fn tried(version: &str) -> bool {
    path().and_then(|p| std::fs::read_to_string(p).ok()).is_some_and(|t| tried_in(&t, version, secs_now()))
}

fn save_at(path: &Path, version: &str, at: u64) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    std::fs::write(path, serde_json::to_string(&Tried { version: version.to_owned(), at })?)
}

/// Remembers a relaunch about to happen. False when it could not be saved: then there must be none, since nothing
/// would stop the next one.
#[must_use]
pub(super) fn remember(version: &str) -> bool {
    path().is_some_and(|p| save_at(&p, version, secs_now()).inspect_err(|e| tracing::warn!("relaunch record: {e}")).is_ok())
}

#[cfg(test)]
mod tests {
    use super::{save_at, tried_in};

    #[test]
    fn one_version_relaunches_once_a_day() {
        let dir = std::env::temp_dir().join(format!("kun-tried-{}", std::process::id()));
        let file = dir.join("relaunched.json");
        save_at(&file, "0.4.0", 1000).unwrap();
        let text = std::fs::read_to_string(&file).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(tried_in(&text, "0.4.0", 1000 + 3600));
        assert!(!tried_in(&text, "0.4.0", 1000 + 25 * 3600), "tomorrow it may try again");
        assert!(!tried_in(&text, "0.4.1", 1000 + 60), "a newer version is not held back");
        assert!(!tried_in("nonsense", "0.4.0", 1000));
    }
}
