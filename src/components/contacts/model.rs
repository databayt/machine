//! The shapes contacts shares with the page (ts-rs → `types.ts`), the server, and the stable error
//! codes. Nothing here ever holds a password, a name or an address in a log line.

use std::fmt;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Namecheap Private Email: `SabreDAV`, no `.well-known`.
pub const DAV_ORIGIN: &str = "https://dav.privateemail.com";
/// Where each mailbox's address books live: `<home><address>/`.
pub const BOOKS_HOME: &str = "/dav.php/addressbooks/";

/// Every network call gives up after this long.
pub const TIMEOUT_SECS: u64 = 20;
/// A server answer larger than this is refused (bytes).
pub const MAX_ANSWER: usize = 16 * 1024 * 1024;
/// A mailbox's list is reused for this long before it is read again (seconds).
pub const CACHE_SECS: u64 = 600;
/// What `search` returns when the page names no limit.
pub const DEFAULT_LIMIT: usize = 8;
/// The most `search` ever returns.
pub const MAX_LIMIT: usize = 50;
/// The longest query, name or address taken (characters).
pub const MAX_TEXT: usize = 300;
/// The PRODID every card we write carries (the library's own names a trademark that is not ours).
pub const PRODID: &str = "-//Databayt//Kun Machine//EN";

/// One person in a company address book.
///
/// A `search` result narrows `emails` to the one address being suggested.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "contacts/types.ts")]
pub struct Contact {
    pub uid: String,
    pub name: String,
    pub emails: Vec<String>,
    pub org: Option<String>,
    /// The address book it lives in (its address on the server).
    pub book: String,
    /// The company mailbox whose book holds it.
    pub mailbox: String,
}

/// Stable codes for the page. The text never carries a password or a contact.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum ConError {
    #[error("bad_password")]
    BadPassword,
    #[error("unreachable")]
    Unreachable,
    #[error("not_connected")]
    NotConnected,
    #[error("bad_address")]
    BadAddress,
    /// The input cannot be a contact (an address that is not one).
    #[error("invalid")]
    Invalid,
    #[error("not_found")]
    NotFound,
    /// Every address book of the mailbox is read-only.
    #[error("forbidden")]
    Forbidden,
    #[error("failed")]
    Failed,
}

impl ConError {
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
            Self::Forbidden => "forbidden",
            Self::Failed => "failed",
        }
    }
}

impl Serialize for ConError {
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

