use tauri::{AppHandle, Runtime, ipc::Invoke};

use super::{
    columns::{Column, columns},
    model::{Answer, CalError, CalEvent, CalInfo, Draft, Invite},
    service, watch,
    wire::RealWire,
};
use crate::profile::OsStore;

/// The calendars of a mailbox (those that hold events).
///
/// # Errors
/// `not_connected`, `bad_address`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
async fn calendars(address: String) -> Result<Vec<CalInfo>, CalError> {
    service::calendars(&OsStore, &RealWire, &address).await
}

/// Events and occurrences overlapping `[from, to)`, both RFC 3339 UTC instants, at most 400 days.
///
/// # Errors
/// `invalid`, `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
async fn events(address: String, from: String, to: String) -> Result<Vec<CalEvent>, CalError> {
    service::events(&OsStore, &RealWire, &address, &from, &to).await
}

/// `calendar_watch` — `on` leases one window of the `events` read for these mailboxes: it is read every five minutes and the
/// lists (one per address, null for a mailbox whose read failed) come as `calendar/<scope>/…://live` when they changed. The
/// page builds the name with `liveKey("calendar", scope, addresses.join(","), from, to)`.
#[tauri::command]
async fn calendar_watch<R: Runtime>(app: AppHandle<R>, on: bool, scope: String, addresses: Vec<String>, from: String, to: String) {
    watch::set(&app, on, &scope, addresses, from, to);
}

/// One event by its resource address.
///
/// # Errors
/// `not_found`, `invalid`, plus the connection codes.
#[tauri::command]
async fn event(address: String, href: String) -> Result<CalEvent, CalError> {
    service::get(&OsStore, &RealWire, &address, &href).await
}

/// Creates an event in a calendar; the server mails the guests.
///
/// # Errors
/// `invalid`, `forbidden`, plus the connection codes.
#[tauri::command]
async fn create(address: String, calendar: String, draft: Draft) -> Result<CalEvent, CalError> {
    service::create(&OsStore, &RealWire, &address, &calendar, &draft).await
}

/// Changes an event while it still has `etag`.
///
/// # Errors
/// `changed`, `unsupported`, `forbidden`, `invalid`, `not_found`, plus the connection codes.
#[tauri::command]
async fn update(address: String, href: String, etag: String, draft: Draft) -> Result<CalEvent, CalError> {
    service::update(&OsStore, &RealWire, &address, &href, &etag, &draft).await
}

/// Deletes an event while it still has `etag`.
///
/// # Errors
/// `changed`, `forbidden`, `invalid`, plus the connection codes.
#[tauri::command]
async fn remove(address: String, href: String, etag: String) -> Result<(), CalError> {
    service::delete(&OsStore, &RealWire, &address, &href, &etag).await
}

/// Answers an invitation by its `uid`. `ics` (the invitation's text) is filed when no calendar
/// holds the event yet.
///
/// # Errors
/// `not_found`, `invalid`, plus the connection codes.
#[tauri::command]
async fn rsvp(address: String, uid: String, answer: Answer, ics: Option<String>) -> Result<CalEvent, CalError> {
    service::rsvp(&OsStore, &RealWire, &address, &uid, answer, ics.as_deref()).await
}

/// An invitation's facts from its `.ics` text (no network).
///
/// # Errors
/// `invalid` when the text holds no event, `bad_address`.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)] // Tauri hands owned arguments
fn invite(address: String, ics: String) -> Result<Invite, CalError> {
    service::invite(&address, &ics)
}

/// What the time grid and the month draw for `days` (`YYYY-MM-DD`): the events on each, in order, with the minutes they cover and
/// their columns, read in the viewer's `zone`. `min_length` is the shortest height an event is drawn (minutes).
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)] // Tauri hands owned arguments
fn day_columns(events: Vec<CalEvent>, days: Vec<String>, zone: String, min_length: u32) -> Vec<Column> {
    columns(&events, &days, &zone, min_length)
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![calendars, events, calendar_watch, event, create, update, remove, rsvp, invite, day_columns]
}
