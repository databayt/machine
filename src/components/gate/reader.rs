//! One reader for a new request: the department first, then kun's matcher once, inside that department.
//!
//! The two used to decide apart. kun's matcher ran first, in the department on the screen, and its answer ended the matter; the
//! gate, which reads the words against every department, was asked only when the matcher found nothing. On kun's exam bank
//! (23 Dec 2026, 1,407 questions) this order finds the right formula from a wrong department about three to seven times as often,
//! and loses under one question in a hundred typed where they belong.

use crate::{
    intent::{self, Reading, Request},
    pack::station::{self, Match, StationFocus},
};

/// Where the matcher looks: the department the words name, else the one on the screen. The bool: the person's focus counts there.
#[must_use]
pub fn place(selected: &str, reading: Option<&Reading>) -> (String, bool) {
    match reading.and_then(|r| r.gate.dept.as_deref()) {
        Some(d) if d != selected => (d.to_owned(), false),
        _ => (selected.to_owned(), true),
    }
}

/// The answer as the page reads it: `dept` names a department only when it is not the one on the screen.
#[must_use]
pub fn placed(mut m: Match, selected: &str, dept: String) -> Match {
    let at = m.dept.take().unwrap_or(dept);
    m.dept = (at != selected).then_some(at);
    m
}

/// The formula the words ask for, and where. Never fails: a text nobody could read is matched on the screen's own department.
pub async fn read_request(selected: &str, text: &str, source: &str, repo: Option<&str>, focus: &StationFocus) -> Match {
    let request = Request { text: text.to_owned(), source: source.to_owned(), selected_dept: selected.to_owned(), repo: repo.map(str::to_owned), ..Request::default() };
    let reading = tauri::async_runtime::spawn_blocking(move || intent::read_now(&request).ok()).await.ok().flatten();
    let (dept, focused) = place(selected, reading.as_ref());
    let none = StationFocus::default();
    let m = station::match_text(&dept, text, repo, if focused { focus } else { &none }).await;
    // With no formula there is nothing to place: `prepare` reads the words again and puts the request where it belongs.
    if m.id.is_none() && !focused { Match::default() } else { placed(m, selected, dept) }
}

#[cfg(test)]
#[path = "reader_test.rs"]
mod tests;
