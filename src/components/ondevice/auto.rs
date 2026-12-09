//! `ondevice::auto` — when the model comes down without being asked. The decision is one pure function; `actions` reads the
//! facts and acts on it.

use super::fit::MIN_FREE_MB;

/// Disk to leave free beyond the downloads themselves (2 GB).
pub(super) const SPARE: u64 = 2 * 1024 * 1024 * 1024;

/// Whether to start the download now. Only from `none`: a download the person paused is theirs to resume, and a failure is
/// not retried over and over. Memory that cannot be read does not forbid it.
#[must_use]
pub(super) const fn should_auto_install(local_auto: bool, state: &str, free_disk: u64, need: u64, free_mb: Option<u64>) -> bool {
    let state_none = matches!(state.as_bytes(), b"none");
    let memory_ok = match free_mb {
        Some(f) => f >= MIN_FREE_MB,
        None => true,
    };
    local_auto && state_none && free_disk >= need && memory_ok
}

#[cfg(test)]
#[path = "auto_test.rs"]
mod tests;
