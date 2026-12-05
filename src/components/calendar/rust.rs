//! calendar — the company mailboxes' calendars inside the app, over `CalDAV` on Namecheap Private
//! Email (`SabreDAV` at dav.privateemail.com).
//!
//! No password lives here: the mailbox's own login is read from the OS credential store, where the
//! mail feature keeps it (`mail/<address>`), and never reaches JS. The server does the scheduling
//! (RFC 6638): putting an event with guests mails the invitations, and answering one is a `PARTSTAT`
//! change put back. Every network call has a timeout and every failure is a stable code (see
//! `model::CalError`).

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[path = "ics.rs"]
pub mod ics;
#[path = "model.rs"]
pub mod model;
#[path = "service.rs"]
pub mod service;
#[path = "wire.rs"]
pub mod wire;

use crate::profile::OsStore;
use model::{Answer, CalError, CalEvent, CalInfo, Draft, Invite};
use wire::RealWire;

/// The calendars of a mailbox (those that hold events).
///
/// # Errors
/// `not_connected`, `bad_address`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
pub async fn calendars(address: String) -> Result<Vec<CalInfo>, CalError> {
    service::calendars(&OsStore, &RealWire, &address).await
}

/// Events and occurrences overlapping `[from, to)`, both RFC 3339 UTC instants, at most 400 days.
///
/// # Errors
/// `invalid`, `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
pub async fn events(address: String, from: String, to: String) -> Result<Vec<CalEvent>, CalError> {
    service::events(&OsStore, &RealWire, &address, &from, &to).await
}

/// One event by its resource address.
///
/// # Errors
/// `not_found`, `invalid`, plus the connection codes.
#[tauri::command]
pub async fn event(address: String, href: String) -> Result<CalEvent, CalError> {
    service::get(&OsStore, &RealWire, &address, &href).await
}

/// Creates an event in a calendar; the server mails the guests.
///
/// # Errors
/// `invalid`, `forbidden`, plus the connection codes.
#[tauri::command]
pub async fn create(address: String, calendar: String, draft: Draft) -> Result<CalEvent, CalError> {
    service::create(&OsStore, &RealWire, &address, &calendar, &draft).await
}

/// Changes an event while it still has `etag`.
///
/// # Errors
/// `changed`, `unsupported`, `forbidden`, `invalid`, `not_found`, plus the connection codes.
#[tauri::command]
pub async fn update(address: String, href: String, etag: String, draft: Draft) -> Result<CalEvent, CalError> {
    service::update(&OsStore, &RealWire, &address, &href, &etag, &draft).await
}

/// Deletes an event while it still has `etag`.
///
/// # Errors
/// `changed`, `forbidden`, `invalid`, plus the connection codes.
#[tauri::command]
pub async fn remove(address: String, href: String, etag: String) -> Result<(), CalError> {
    service::delete(&OsStore, &RealWire, &address, &href, &etag).await
}

/// Answers an invitation by its `uid`. `ics` (the invitation's text) is filed when no calendar
/// holds the event yet.
///
/// # Errors
/// `not_found`, `invalid`, plus the connection codes.
#[tauri::command]
pub async fn rsvp(address: String, uid: String, answer: Answer, ics: Option<String>) -> Result<CalEvent, CalError> {
    service::rsvp(&OsStore, &RealWire, &address, &uid, answer, ics.as_deref()).await
}

/// An invitation's facts from its `.ics` text (no network).
///
/// # Errors
/// `invalid` when the text holds no event, `bad_address`.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)] // Tauri hands owned arguments
pub fn invite(address: String, ics: String) -> Result<Invite, CalError> {
    service::invite(&address, &ics)
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("calendar")
        .invoke_handler(tauri::generate_handler![calendars, events, event, create, update, remove, rsvp, invite])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
