//! The calendar logic, generic over the wire and the secret store, so the tests run on fakes and
//! never touch a network or a Keychain.
//!
//! The server (`SabreDAV`) does the scheduling, RFC 6638: an event with guests that is PUT is mailed
//! to them by the server, and an answer is our own `PARTSTAT` PUT back. Nothing here sends an iTIP
//! message over SMTP.

use mailcraft_dav::{http::Secret, href::TrustedOrigin, request::Endpoint};

use crate::profile::SecretStore;

use super::{
    ics,
    model::{Answer, CalError, CalEvent, CalInfo, CALENDARS_HOME, Creds, DAV_ORIGIN, Draft, Invite},
    session::Session,
    wire::{Req, Resp, Wire},
};

fn password(store: &impl SecretStore, address: &str) -> Option<String> {
    // The same key the mail feature keeps the mailbox password under: one login, two protocols.
    store.get(&crate::messages::model::secret_account(address)).ok().flatten().filter(|p| !p.is_empty())
}

pub(super) fn creds(store: &impl SecretStore, address: &str) -> Result<Creds, CalError> {
    let m = crate::messages::model::mailbox(address).map_err(|_| CalError::BadAddress)?;
    let password = password(store, m.address).ok_or(CalError::NotConnected)?;
    Ok(Creds { address: m.address.to_owned(), password })
}

pub(super) fn endpoint(c: &Creds) -> Result<Endpoint, CalError> {
    let origin = TrustedOrigin::from_account_settings(DAV_ORIGIN).map_err(|_| CalError::Failed)?;
    let secret = Secret::basic(&c.address, &c.password).map_err(|_| CalError::BadAddress)?;
    Ok(Endpoint::new(origin, Some(secret)))
}

pub(super) fn home_of(address: &str) -> String {
    format!("{CALENDARS_HOME}{address}/")
}

/// The statuses that mean the call worked.
pub(super) fn ok(r: Resp) -> Result<Resp, CalError> {
    match r.status {
        200..=299 => Ok(r),
        401 => Err(CalError::BadPassword),
        403 => Err(CalError::Forbidden),
        404 | 410 => Err(CalError::NotFound),
        412 => Err(CalError::Changed),
        _ => Err(CalError::Failed),
    }
}

pub(super) fn req_of(r: Result<mailcraft_dav::http::HttpRequest, mailcraft_dav::request::RequestError>) -> Result<Req, CalError> {
    r.map(|r| Req::of(&r)).map_err(|_| CalError::Invalid)
}

// ---- the commands' bodies ----

/// The calendars of a mailbox.
///
/// # Errors
/// `not_connected`, `bad_address`, `bad_password`, `unreachable`, `failed`.
pub async fn calendars(store: &impl SecretStore, wire: &impl Wire, address: &str) -> Result<Vec<CalInfo>, CalError> {
    Session::open(store, wire, address)?.calendars().await
}

/// Every event and occurrence overlapping `[from, to)` (RFC 3339 UTC instants), in every calendar.
///
/// # Errors
/// `invalid` for a window that is not one, plus the connection codes.
pub async fn events(store: &impl SecretStore, wire: &impl Wire, address: &str, from: &str, to: &str) -> Result<Vec<CalEvent>, CalError> {
    let (f, t) = (ics::parse_instant(from).ok_or(CalError::Invalid)?, ics::parse_instant(to).ok_or(CalError::Invalid)?);
    Session::open(store, wire, address)?.events(f, t).await
}

/// One event.
///
/// # Errors
/// `not_found`, `invalid`, plus the connection codes.
pub async fn get(store: &impl SecretStore, wire: &impl Wire, address: &str, href: &str) -> Result<CalEvent, CalError> {
    Session::open(store, wire, address)?.event(href).await
}

/// Creates an event in `calendar`; the server mails the guests.
///
/// # Errors
/// `invalid`, `forbidden`, plus the connection codes.
pub async fn create(store: &impl SecretStore, wire: &impl Wire, address: &str, calendar: &str, draft: &Draft) -> Result<CalEvent, CalError> {
    Session::open(store, wire, address)?.create(calendar, draft).await
}

/// Changes an event, only while it still has `etag`.
///
/// # Errors
/// `changed` when someone else changed it, `unsupported` for a series with changed occurrences,
/// `forbidden`, `invalid`, `not_found`, plus the connection codes.
pub async fn update(
    store: &impl SecretStore,
    wire: &impl Wire,
    address: &str,
    href: &str,
    etag: &str,
    draft: &Draft,
) -> Result<CalEvent, CalError> {
    Session::open(store, wire, address)?.update(href, etag, draft).await
}

/// Deletes an event, only while it still has `etag` (already gone is fine).
///
/// # Errors
/// `changed`, `forbidden`, `invalid`, plus the connection codes.
pub async fn delete(store: &impl SecretStore, wire: &impl Wire, address: &str, href: &str, etag: &str) -> Result<(), CalError> {
    Session::open(store, wire, address)?.delete(href, etag).await
}

/// Answers an invitation: our own `PARTSTAT` on our copy, PUT back; the server sends the reply.
/// `ics` is the invitation's own text, filed when no calendar holds `uid` yet.
///
/// # Errors
/// `not_found` when no calendar holds it and no text came, `invalid` when this mailbox is not a
/// guest, plus the connection codes.
pub async fn rsvp(
    store: &impl SecretStore,
    wire: &impl Wire,
    address: &str,
    uid: &str,
    answer: Answer,
    ics_text: Option<&str>,
) -> Result<CalEvent, CalError> {
    Session::open(store, wire, address)?.rsvp(uid, answer, ics_text).await
}

/// An invitation's facts, from its `.ics` text. No network.
///
/// # Errors
/// `invalid` when the text holds no event, `bad_address` for a mailbox that is not ours.
pub fn invite(address: &str, ics_text: &str) -> Result<Invite, CalError> {
    let m = crate::messages::model::mailbox(address).map_err(|_| CalError::BadAddress)?;
    ics::invite(ics_text, m.address).ok_or(CalError::Invalid)
}
