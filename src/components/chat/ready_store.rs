//! The stored states: targets, the file, when a state stops counting, and who is told of a change.

use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock, PoisonError},
};

use crate::{door::bus::IMAGE_SEATS, driver::DriverKind};

use super::check::probe_kind;
use super::clock::{now_secs, parse_until};
use super::types::{State, Stored};

/// A limit with no known end lasts this long.
const LIMIT_SECS: u64 = 3600;

const DAY_SECS: u64 = 24 * 3600;

/// The longest `until` text kept.
const MAX_UNTIL: usize = 120;

/// The target id of an agent.
#[must_use]
pub fn agent_target(kind: DriverKind) -> String {
    format!("agent:{}", kind.binary().trim_end_matches(".sh").trim_start_matches("kun-"))
}

/// The target id of a seat.
#[must_use]
pub fn seat_target(id: &str) -> String {
    format!("seat:{id}")
}

/// The target id of a picture seat. It draws in the vault Chrome, whose sign-ins are not the app's own seats'.
#[must_use]
pub fn image_target(id: &str) -> String {
    format!("image:{id}")
}

/// The agents that have a row: the programs on disk.
pub(super) fn agents() -> impl Iterator<Item = DriverKind> {
    DriverKind::ALL.into_iter()
}

fn valid_target(target: &str) -> bool {
    match target.split_once(':') {
        Some(("agent", name)) => agents().any(|k| agent_target(k) == format!("agent:{name}")),
        Some(("seat", id)) => crate::brainstorm::valid_seat_id(id),
        Some(("image", id)) => IMAGE_SEATS.contains(&id),
        _ => false,
    }
}

fn file_in(dir: &Path) -> PathBuf {
    dir.join("ready.json")
}

/// The stored states; a missing or damaged file is empty.
#[must_use]
pub fn read_in(dir: &Path) -> BTreeMap<String, Stored> {
    std::fs::read_to_string(file_in(dir)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

static WRITE: Mutex<()> = Mutex::new(());

/// When a stored state stops counting, in epoch seconds; `None` when only a new answer ends it. A limit ends at its time,
/// or after an hour. A target with no sign-in check (Antigravity, the free lane, a picture seat) is hidden by its own last
/// run, so it must come back by itself to be tried again: a picture seat's sign-in after an hour, the others after a day.
/// A restricted account is tried again after a week: it is lifted by its owner, not by time.
fn ends_at(target: &str, s: &Stored) -> Option<u64> {
    let image = target.starts_with("image:");
    let checked = target.starts_with("seat:") || agents().any(|k| probe_kind(k) && agent_target(k) == target);
    let after = match s.state {
        State::Ready => return None,
        State::Limit => return Some(s.until_at.unwrap_or(s.at.saturating_add(LIMIT_SECS))),
        State::Login if checked => return None,
        State::Login if image => LIMIT_SECS,
        State::Restricted => 7 * DAY_SECS,
        State::Login => DAY_SECS,
    };
    Some(s.at.saturating_add(after))
}

/// What a stored state means at `now` (see [`ends_at`]).
pub(super) fn effective(target: &str, s: &Stored, now: u64) -> State {
    if ends_at(target, s).is_some_and(|end| end <= now) { State::Ready } else { s.state }
}

fn clip(text: &str) -> String {
    text.chars().take(MAX_UNTIL).collect::<String>().trim().to_owned()
}

/// Sets `target`'s state. True when something changed (the file is written only then). A target that is not an agent
/// or a seat is ignored.
pub fn set_in(dir: &Path, target: &str, state: State, until: Option<&str>, now: u64) -> bool {
    if !valid_target(target) {
        return false;
    }
    let until = until.map(clip).filter(|u| !u.is_empty());
    let _guard = WRITE.lock().unwrap_or_else(PoisonError::into_inner);
    let mut all = read_in(dir);
    if let Some(prev) = all.get(target)
        && effective(target, prev, now) == state
        && prev.state == state
        && prev.until == until
    {
        return false;
    }
    let until_at = until.as_deref().and_then(parse_until);
    all.insert(target.to_owned(), Stored { state, at: now, until, until_at });
    let body = serde_json::to_string_pretty(&all).unwrap_or_default();
    crate::brainstorm::seats::write_private(&file_in(dir), body.as_bytes()).is_ok()
}

pub(super) static NOTIFY: OnceLock<Box<dyn Fn() + Send + Sync>> = OnceLock::new();

/// Registers what is called when a stored state changes (the app sends [`EVENT`]).
pub fn set_notifier(f: impl Fn() + Send + Sync + 'static) {
    let _ = NOTIFY.set(Box::new(f));
}

/// The app's own folder; nothing is stored during the unit tests (their `_in` forms take a folder).
pub(super) fn store_dir() -> Option<PathBuf> {
    if cfg!(test) {
        return None;
    }
    crate::pack::machine_dir().ok()
}

/// Sets the state of `target` in the app's folder and tells the UI when it changed.
pub fn set(target: &str, state: State, until: Option<&str>) {
    let Some(dir) = store_dir() else { return };
    if set_in(&dir, target, state, until, now_secs())
        && let Some(f) = NOTIFY.get()
    {
        f();
    }
}
