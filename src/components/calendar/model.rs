//! The shapes calendar shares with the page (ts-rs → `types.ts`), the server, and the stable error
//! codes. Times cross the wire as text: a timed event is an RFC 3339 UTC instant
//! (`2026-12-20T09:00:00Z`), an all-day event a plain date (`2026-12-20`, its end exclusive).
//! Nothing here ever holds a password or an event body in a log line.

use std::fmt;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Namecheap Private Email: `SabreDAV`, no `.well-known`.
pub const DAV_ORIGIN: &str = "https://dav.privateemail.com";
/// Where each mailbox's calendars live: `<home><address>/`.
pub const CALENDARS_HOME: &str = "/dav.php/calendars/";

/// Every network call gives up after this long.
pub const TIMEOUT_SECS: u64 = 20;
/// The longest window one `events` call may ask for (days): a year and a bit.
pub const MAX_WINDOW_DAYS: i64 = 400;
/// What a title, a place and a description may hold (characters).
pub const MAX_TITLE: usize = 300;
pub const MAX_LOCATION: usize = 300;
pub const MAX_DESCRIPTION: usize = 8_000;
pub const MAX_ATTENDEES: usize = 50;
/// A server answer larger than this is refused (bytes).
pub const MAX_ANSWER: usize = 8 * 1024 * 1024;
/// The PRODID every event we write carries (the library's own names a trademark that is not ours).
pub const PRODID: &str = "-//Databayt//Kun Machine//EN";

/// How one person answered an invitation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "calendar/types.ts")]
pub enum Answer {
    /// No answer yet (`NEEDS-ACTION`).
    #[default]
    None,
    Accepted,
    Tentative,
    Declined,
}

/// A name and an address.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "calendar/types.ts")]
pub struct Person {
    pub name: String,
    pub addr: String,
}

/// An invited person and their answer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "calendar/types.ts")]
pub struct Guest {
    pub name: String,
    pub addr: String,
    pub answer: Answer,
    pub optional: bool,
}

/// One calendar of a mailbox.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "calendar/types.ts")]
pub struct CalInfo {
    /// The collection's address on the server (what the other commands take back).
    pub href: String,
    pub name: String,
    /// `#RRGGBB`, when the server gives one.
    pub color: Option<String>,
    pub read_only: bool,
}

/// One event, or one occurrence of a series, as the page draws it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "calendar/types.ts")]
#[allow(clippy::struct_excessive_bools)] // the page's own flags: all-day, series, changed series, cancelled
pub struct CalEvent {
    pub uid: String,
    /// The collection it lives in.
    pub calendar: String,
    /// The resource's address, for `get`, `update`, `delete`.
    pub href: String,
    /// `If-Match` for the next write; none for an invitation not saved yet.
    pub etag: Option<String>,
    pub title: String,
    pub location: String,
    pub description: String,
    /// A UTC instant for a timed event, a date for an all-day one.
    pub start: String,
    /// Exclusive for an all-day event.
    pub end: String,
    pub all_day: bool,
    /// The IANA zone it was written in, or empty (then UTC).
    pub zone: String,
    /// Part of a series (every occurrence of it shares `href`).
    pub recurring: bool,
    /// The series has changed occurrences, so this resource is not edited here.
    pub complex: bool,
    pub cancelled: bool,
    pub organizer: Option<Person>,
    pub guests: Vec<Guest>,
    /// This mailbox's own answer, when it is a guest.
    pub mine: Option<Answer>,
}

/// What the page sends to create or change an event.
#[derive(Debug, Clone, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "calendar/types.ts")]
pub struct Draft {
    pub title: String,
    /// A UTC instant for a timed event, a date for an all-day one.
    pub start: String,
    /// Same form as `start`; all-day: exclusive.
    pub end: String,
    pub all_day: bool,
    /// The IANA zone the person made it in (empty: UTC).
    pub zone: String,
    pub location: String,
    pub description: String,
    /// Invitees' addresses; the server mails the invitations.
    pub guests: Vec<String>,
    /// The event's id, when the page needs it before the event exists (a meeting link is derived
    /// from it). A new event only; a change keeps the id it has. Checked by `valid_uid`.
    #[serde(default)]
    #[ts(optional)]
    pub uid: Option<String>,
}

/// Whether `uid` may be the id of a new event: 1 to 255 characters, ASCII letters, digits and
/// `- _ . @` only, and a part before the first `@` that is safe as the resource's file name
/// (the same rule the `CalDAV` request builder applies).
#[must_use]
pub fn valid_uid(uid: &str) -> bool {
    let name = uid.split('@').next().unwrap_or("");
    (1..=255).contains(&uid.len())
        && uid.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '@'))
        && !name.is_empty()
        && name.len() <= 100
        && !name.starts_with('.')
}

/// An invitation read from an `.ics`, for the card in the mail reader.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "calendar/types.ts")]
pub struct Invite {
    pub uid: String,
    /// `REQUEST`, `CANCEL`, `REPLY`, `PUBLISH`…, or empty.
    pub method: String,
    pub title: String,
    pub start: String,
    pub end: String,
    pub all_day: bool,
    pub zone: String,
    pub location: String,
    pub organizer: Option<Person>,
    pub guests: Vec<Guest>,
    /// This mailbox's answer so far, when it is a guest.
    pub mine: Option<Answer>,
    /// Whether this mailbox is one of the invited.
    pub invited: bool,
}

/// Stable codes for the page. The text never carries a password or an event.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum CalError {
    #[error("bad_password")]
    BadPassword,
    #[error("unreachable")]
    Unreachable,
    #[error("not_connected")]
    NotConnected,
    #[error("bad_address")]
    BadAddress,
    /// The input cannot be an event (no title, the end before the start, a bad time or guest).
    #[error("invalid")]
    Invalid,
    #[error("not_found")]
    NotFound,
    /// Someone changed it since it was read (`If-Match` failed).
    #[error("changed")]
    Changed,
    /// The calendar is read-only for this mailbox.
    #[error("forbidden")]
    Forbidden,
    /// A series with changed occurrences: not edited here.
    #[error("unsupported")]
    Unsupported,
    #[error("store")]
    Store,
    #[error("failed")]
    Failed,
}

impl CalError {
    /// The code the page switches on.
    #[must_use]
    pub fn code(self) -> &'static str {
        match self {
            Self::BadPassword => "bad_password",
            Self::Unreachable => "unreachable",
            Self::NotConnected => "not_connected",
            Self::BadAddress => "bad_address",
            Self::Invalid => "invalid",
            Self::NotFound => "not_found",
            Self::Changed => "changed",
            Self::Forbidden => "forbidden",
            Self::Unsupported => "unsupported",
            Self::Store => "store",
            Self::Failed => "failed",
        }
    }
}

impl Serialize for CalError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(self.code())
    }
}

/// A mailbox's login: held only for the length of one call, never printed.
pub struct Creds {
    pub address: String,
    pub password: String,
}

impl fmt::Debug for Creds {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Creds").field("address", &self.address).field("password", &"…").finish()
    }
}
