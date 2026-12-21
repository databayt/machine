//! What the Health tab and the heartbeat know about this app's update, without a network call:
//! the last check's answer (kept in memory when a check finishes) and the last saved failure.

use std::{
    sync::{Mutex, PoisonError},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::{
    check::with_staged,
    last_error::{self, LastError, Stage},
    staging::{has_staged, is_stuck},
    types::UpdateInfo,
};

/// The heartbeat carries at most this many characters of an error.
const ERROR_CAP: usize = 200;

struct Checked {
    at: u64,
    update: Option<UpdateInfo>,
}

static LAST: Mutex<Option<Checked>> = Mutex::new(None);

fn secs_now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// Keeps the answer of a check that just finished (`None`: this version is current).
pub(super) fn note(update: Option<UpdateInfo>) {
    *LAST.lock().unwrap_or_else(PoisonError::into_inner) = Some(Checked { at: secs_now(), update });
}

/// Everything the Health card shows. `current` is always the running version.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "health/types.ts")]
pub(super) struct UpdateStatus {
    pub current: String,
    /// Unix seconds of the last finished check; null before the first one.
    #[ts(type = "number | null")]
    pub checked_at: Option<u64>,
    /// The newer version, when the last check found one.
    pub update: Option<UpdateInfo>,
    pub last_error: Option<LastError>,
    /// True when a ready update has waited two days: something left open holds it off.
    pub stuck: bool,
}

/// `update_status` — read from memory and disk only.
#[must_use]
pub(super) fn current() -> UpdateStatus {
    let last = LAST.lock().unwrap_or_else(PoisonError::into_inner);
    UpdateStatus {
        current: env!("CARGO_PKG_VERSION").to_owned(),
        checked_at: last.as_ref().map(|c| c.at),
        update: last.as_ref().and_then(|c| c.update.clone()).and_then(|u| with_staged(Some(u))),
        last_error: last_error::read(),
        stuck: is_stuck(),
    }
}

/// The heartbeat's word for the state: `staged`, `failed`, `available`, `up-to-date` or `unknown`.
/// `checked` is `None` before any check finished, `Some(None)` when the last one found nothing.
#[must_use]
pub(super) fn derive(checked: Option<bool>, staged: bool, error: Option<&LastError>) -> (&'static str, Option<String>) {
    if staged && error.is_none_or(|e| e.stage != Stage::ExitInstall) {
        return ("staged", None);
    }
    if let Some(e) = error {
        return ("failed", Some(e.message.chars().take(ERROR_CAP).collect()));
    }
    match checked {
        None => ("unknown", None),
        Some(true) => ("available", None),
        Some(false) => ("up-to-date", None),
    }
}

/// `(update_state, update_error)` for the heartbeat.
#[must_use]
pub fn beat() -> (String, Option<String>) {
    let checked = LAST
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .as_ref()
        .map(|c| c.update.is_some());
    let (state, error) = derive(checked, has_staged(), last_error::read().as_ref());
    (state.to_owned(), error)
}

#[cfg(test)]
#[path = "status_test.rs"]
mod tests;
