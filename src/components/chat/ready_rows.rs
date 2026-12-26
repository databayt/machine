//! The rows the picker reads, and why a target is blocked.

use std::path::{Path, PathBuf};

use crate::{
    door::bus::{HUB_SEAT, Hands, IMAGE_SEATS, Runner as _},
    driver::{self, DriverKind},
};

use super::check::run_checks;
use super::clock::{now_secs, parse_until};
use super::store::{
    agent_target, agents, effective, image_target, read_in, seat_target, set, store_dir,
};
use super::types::{Ready, Reason, State, Stored};
use super::watch::classify_text;

/// The state of a seat from its saved account file, when it has none stored.
fn seat_from_account(seats_dir: &Path, id: &str) -> Option<bool> {
    crate::brainstorm::seats::read_cache(seats_dir, id).map(|c| c.signed_in)
}

fn row_from(target: &str, s: &Stored, now: u64) -> Ready {
    match effective(target, s, now) {
        State::Ready => Ready::ok(target),
        State::Login => Ready::not(target, Reason::Login, None),
        State::Limit => Ready::not(target, Reason::Limit, s.until.clone()),
        State::Restricted => Ready::not(target, Reason::Restricted, None),
    }
}

/// The rows: every agent (`installed` says which are on this computer) and every seat id given.
#[must_use]
pub fn rows_in(dir: &Path, seats_dir: &Path, installed: &[DriverKind], seats: &[String], now: u64) -> Vec<Ready> {
    let stored = read_in(dir);
    let mut out = Vec::new();
    for kind in agents() {
        let target = agent_target(kind);
        if !installed.contains(&kind) {
            out.push(Ready::not(&target, Reason::Missing, None));
            continue;
        }
        // No answer about an installed agent counts as ready.
        out.push(stored.get(&target).map_or_else(|| Ready::ok(&target), |s| row_from(&target, s, now)));
    }
    for id in seats {
        let target = seat_target(id);
        out.push(match stored.get(&target) {
            Some(s) => row_from(&target, s, now),
            None => match seat_from_account(seats_dir, id) {
                Some(true) => Ready::ok(&target),
                Some(false) => Ready::not(&target, Reason::Login, None),
                None => Ready::not(&target, Reason::Unknown, None),
            },
        });
    }
    out
}

/// Why `kind` is not ready now, as a bus refusal (`login: …` / `limit: …`); `None` when it is ready or unknown.
#[must_use]
pub fn blocked_in(dir: &Path, kind: DriverKind, name: &str, now: u64) -> Option<String> {
    blocked_target_in(dir, &agent_target(kind), name, now)
}

/// [`blocked_in`] for any target; a picture seat names the Chrome it draws in.
#[must_use]
pub fn blocked_target_in(dir: &Path, target: &str, name: &str, now: u64) -> Option<String> {
    let stored = read_in(dir);
    let s = stored.get(target)?;
    match effective(target, s, now) {
        State::Login if target.starts_with("image:") => Some(format!("login: {name} needs a sign-in in the Chrome Kun draws in")),
        State::Restricted if target.starts_with("image:") => Some(format!("login: {name} is restricted on this account")),
        State::Ready => None,
        State::Login => Some(format!("login: {name} needs a sign-in")),
        State::Restricted => Some(format!("login: {name} needs its account verified: open it once in a terminal")),
        State::Limit => Some(format!("limit: {name} reached its usage limit{}", s.until.as_deref().map(|u| format!(" (resets {u})")).unwrap_or_default())),
    }
}

/// [`blocked_in`] on the app's folder.
#[must_use]
pub fn blocked(kind: DriverKind, name: &str) -> Option<String> {
    store_dir().and_then(|d| blocked_in(&d, kind, name, now_secs()))
}

/// Why a picture seat is not ready now; `None` when it is ready or nothing is known.
#[must_use]
pub fn image_blocked(seat: &str) -> Option<String> {
    let name = if seat == "gemini" { "Gemini" } else { "ChatGPT" };
    store_dir().and_then(|d| blocked_target_in(&d, &image_target(seat), name, now_secs()))
}

/// Records how a picture ended: made, or the seat's own refusal. Any other failure says nothing.
pub fn note_image(seat: &str, error: Option<&str>) {
    let verdict = error.map_or(Some((State::Ready, None)), classify_text);
    if let Some((state, until)) = verdict {
        set(&image_target(seat), state, until.as_deref());
    }
}

/// The picture seats' rows: ready until a picture says otherwise.
#[must_use]
pub fn image_rows_in(dir: &Path, now: u64) -> Vec<Ready> {
    let stored = read_in(dir);
    IMAGE_SEATS
        .iter()
        .map(|id| {
            let target = image_target(id);
            stored.get(&target).map_or_else(|| Ready::ok(&target), |s| row_from(&target, s, now))
        })
        .collect()
}

/// The paid picture seat's row, on every system: ready when signed in to kun. Its limits are kun's, said per picture.
fn hub_row(signed_in: bool) -> Ready {
    let target = image_target(HUB_SEAT);
    if signed_in { Ready::ok(&target) } else { Ready::not(&target, Reason::Login, None) }
}

/// The picture seats' limits as kun's own picture runner keeps them (`limitedUntil`), laid over `rows`: a pack drawn outside
/// the app reaches the same accounts, and the store hears nothing of it. `text` is the runner's file.
pub(super) fn add_runner_limits(rows: &mut [Ready], text: &str, now: u64) {
    let Ok(seats) = serde_json::from_str::<serde_json::Value>(text) else { return };
    for row in rows.iter_mut().filter(|r| r.ready) {
        let until = row.target.strip_prefix("image:").and_then(|id| seats[id]["limitedUntil"].as_str());
        if let Some(until) = until.filter(|u| parse_until(u).is_some_and(|end| end > now)) {
            *row = Ready::not(&row.target, Reason::Limit, Some(until.to_owned()));
        }
    }
}

/// [`rows_now`] with [`add_runner_limits`] from this computer's file.
#[must_use]
pub fn rows_with_runner() -> Vec<Ready> {
    let mut rows = rows_now(false);
    let text = dirs::home_dir().and_then(|h| std::fs::read_to_string(h.join(".claude").join("state").join("media-seats.json")).ok());
    add_runner_limits(&mut rows, &text.unwrap_or_default(), now_secs());
    rows
}

/// `rows` for the app. `fresh` waits for the checks; otherwise the store answers at once and the due checks run behind it,
/// with [`EVENT`] when one changes something, so the list never waits for a slow CLI. Blocking: call it off the async threads.
#[must_use]
pub fn rows_now(fresh: bool) -> Vec<Ready> {
    let dirs = driver::search_dirs();
    let found: Vec<(DriverKind, PathBuf)> = agents().filter_map(|k| driver::find_driver(k, &dirs).map(|b| (k, b))).collect();
    let installed: Vec<DriverKind> = found.iter().map(|(k, _)| *k).collect();
    let (Some(dir), Some(home)) = (store_dir(), dirs::home_dir()) else {
        return rows_in(Path::new(""), Path::new(""), &installed, &[], now_secs());
    };
    if fresh {
        run_checks(&found, &dir, &home, true);
    } else {
        let dir = dir.clone();
        std::thread::spawn(move || run_checks(&found, &dir, &home, false));
    }
    let seats: Vec<String> = crate::brainstorm::seat_infos().into_iter().filter(|s| s.adapter).map(|s| s.id).collect();
    let mut rows = rows_in(&dir, &dir.join("seats"), &installed, &seats, now_secs());
    if Hands.images_ready() {
        rows.extend(image_rows_in(&dir, now_secs()));
    }
    rows.push(hub_row(crate::network::picture::signed_in()));
    rows
}
