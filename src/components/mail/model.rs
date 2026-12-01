//! The shapes mail shares with the page (ts-rs → `types.ts`), the two mailboxes, the host, and the
//! stable error codes. Nothing here ever holds a password or a message body in a log line.

use std::fmt;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Namecheap Private Email: IMAP over implicit TLS.
pub const IMAP_HOST: &str = "mail.privateemail.com";
pub const IMAP_PORT: u16 = 993;
/// Namecheap Private Email: SMTP over implicit TLS (587 with STARTTLS also works; 465 is simplest).
pub const SMTP_HOST: &str = "mail.privateemail.com";
pub const SMTP_PORT: u16 = 465;

/// Every network call gives up after this long.
pub const TIMEOUT_SECS: u64 = 20;
/// Messages per page of the list.
pub const PAGE_SIZE: u32 = 50;
/// How much of each message the list fetches to build a snippet (bytes).
pub const SNIPPET_FETCH_BYTES: u32 = 6144;
/// Snippet length (characters).
pub const SNIPPET_CHARS: usize = 140;
/// A message body to send is capped here (bytes).
pub const MAX_BODY_BYTES: usize = 200_000;
pub const MAX_SUBJECT_CHARS: usize = 300;
pub const MAX_RECIPIENTS: usize = 20;
const MAX_PASSWORD_CHARS: usize = 256;

/// One of the company's mailboxes.
#[derive(Debug)]
pub struct Mailbox {
    pub address: &'static str,
    /// `general` (hi@: general and support) or `sales`.
    pub role: &'static str,
}

pub const MAILBOXES: [Mailbox; 2] = [
    Mailbox { address: "hi@databayt.org", role: "general" },
    Mailbox { address: "sales@databayt.org", role: "sales" },
];

/// The mailbox whose address is exactly `address`.
///
/// # Errors
/// `bad_address` when it is not one of the two.
pub fn mailbox(address: &str) -> Result<&'static Mailbox, MailError> {
    MAILBOXES
        .iter()
        .find(|m| m.address.eq_ignore_ascii_case(address.trim()))
        .ok_or(MailError::BadAddress)
}

/// The credential-store account a mailbox's password lives under.
#[must_use]
pub fn secret_account(address: &str) -> String {
    format!("mail/{address}")
}

/// A password is one line: no control characters, not empty, not huge.
///
/// # Errors
/// `bad_password` when it cannot be a password.
pub fn clean_password(raw: &str) -> Result<String, MailError> {
    let p = raw.trim_end_matches(['\r', '\n']);
    if p.is_empty() || p.chars().count() > MAX_PASSWORD_CHARS || p.chars().any(char::is_control) {
        return Err(MailError::BadPassword);
    }
    Ok(p.to_owned())
}

/// The folders the app shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "mail/types.ts")]
pub enum Folder {
    #[serde(rename = "INBOX")]
    #[ts(rename = "INBOX")]
    Inbox,
    #[serde(rename = "Sent")]
    #[ts(rename = "Sent")]
    Sent,
}

/// A mailbox and whether this computer holds its password.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "mail/types.ts")]
pub struct MailAccount {
    pub address: String,
    pub role: String,
    pub connected: bool,
}

/// A name and an address.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "mail/types.ts")]
pub struct Party {
    pub name: String,
    pub addr: String,
}

/// One row of the list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "mail/types.ts")]
pub struct MailSummary {
    pub uid: u32,
    pub from: Party,
    pub to: Vec<Party>,
    pub subject: String,
    /// RFC 3339, when the message has a date.
    pub date: Option<String>,
    pub seen: bool,
    pub snippet: String,
}

/// A page of the list, newest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "mail/types.ts")]
pub struct MailPage {
    pub items: Vec<MailSummary>,
    pub total: u32,
    pub page: u32,
    pub has_more: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "mail/types.ts")]
pub struct Attachment {
    pub name: String,
    pub size: u32,
}

/// One message, opened. `body` is plain text: HTML is stripped here, never sent to the webview.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "mail/types.ts")]
pub struct MailMessage {
    pub uid: u32,
    pub from: Party,
    pub to: Vec<Party>,
    pub cc: Vec<Party>,
    pub subject: String,
    pub date: Option<String>,
    pub body: String,
    pub attachments: Vec<Attachment>,
}

/// What `send` tells the page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "mail/types.ts")]
pub struct SendOutcome {
    /// False when the mail left but its copy could not be put in Sent.
    pub filed: bool,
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

/// Stable codes for the page. The text never carries a password or a message.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum MailError {
    #[error("bad_password")]
    BadPassword,
    #[error("unreachable")]
    Unreachable,
    #[error("not_connected")]
    NotConnected,
    #[error("bad_address")]
    BadAddress,
    #[error("too_large")]
    TooLarge,
    #[error("empty")]
    Empty,
    #[error("rejected")]
    Rejected,
    #[error("store")]
    Store,
    #[error("failed")]
    Failed,
}

impl MailError {
    /// The code the page switches on.
    #[must_use]
    pub fn code(self) -> &'static str {
        match self {
            Self::BadPassword => "bad_password",
            Self::Unreachable => "unreachable",
            Self::NotConnected => "not_connected",
            Self::BadAddress => "bad_address",
            Self::TooLarge => "too_large",
            Self::Empty => "empty",
            Self::Rejected => "rejected",
            Self::Store => "store",
            Self::Failed => "failed",
        }
    }
}

impl Serialize for MailError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(self.code())
    }
}

/// What a send asks for.
#[derive(Debug, Clone, Deserialize)]
pub struct SendRequest {
    pub address: String,
    pub to: Vec<String>,
    pub cc: Vec<String>,
    pub subject: String,
    pub body: String,
    pub in_reply_to: Option<u32>,
}
