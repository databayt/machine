//! The shapes mail shares with the page (ts-rs → `types.ts`), the mailboxes, the host, and the
//! stable error codes. Nothing here ever holds a password or a message body in a log line.

use std::fmt;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

pub use super::error::MailError;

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
/// Files attached to one outgoing message: how many, how big each, how big all together (bytes).
pub const MAX_ATTACHMENTS: usize = 10;
pub const MAX_ATTACHMENT_BYTES: u64 = 20_000_000;
pub const MAX_ATTACHMENTS_TOTAL_BYTES: u64 = 25_000_000;
/// A folder name is one line and not huge.
const MAX_FOLDER_CHARS: usize = 200;
const MAX_PASSWORD_CHARS: usize = 256;

/// One of the company's mailboxes.
#[derive(Debug)]
pub struct Mailbox {
    pub address: &'static str,
    /// `general` (hi@: general and support), `sales`, or `sajiyah` (the product's own inbox, only for who connects it).
    pub role: &'static str,
}

pub const MAILBOXES: [Mailbox; 3] = [
    Mailbox { address: "hi@databayt.org", role: "general" },
    Mailbox { address: "sales@databayt.org", role: "sales" },
    Mailbox { address: "hi@sajiyah.com", role: "sajiyah" },
];

/// The mailbox whose address is exactly `address`.
///
/// # Errors
/// `bad_address` when it is not one of them.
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

/// The credential-store account a mailbox's SMTP (sending) password lives under, when it differs from the IMAP one.
#[must_use]
pub fn smtp_secret_account(address: &str) -> String {
    format!("smtp/{address}")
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

/// What a folder is for, from its special-use flag or its well-known name.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "messages/types.ts", rename_all = "lowercase")]
pub enum FolderRole {
    Inbox,
    Sent,
    Drafts,
    Trash,
    Archive,
    Junk,
    Other,
}

/// One IMAP folder. `name` is what the server calls it (sent back as-is); `label` is for people.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "messages/types.ts")]
pub struct MailFolder {
    pub name: String,
    pub label: String,
    pub role: FolderRole,
}

/// How many messages a folder holds and how many of them are unread (`STATUS (MESSAGES UNSEEN)`).
/// `name` is the server's folder name, as in `MailFolder.name`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "messages/types.ts")]
pub struct FolderCount {
    pub name: String,
    pub total: u32,
    pub unseen: u32,
}

/// A folder name from the page: one line, not empty, not huge. IMAP quotes it; this keeps the
/// control characters (line breaks above all) out of the command.
///
/// # Errors
/// `failed` when it cannot be a folder name.
pub fn clean_folder(raw: &str) -> Result<String, MailError> {
    let n = raw.trim();
    if n.is_empty() || n.chars().count() > MAX_FOLDER_CHARS || n.chars().any(char::is_control) {
        return Err(MailError::Failed);
    }
    Ok(n.to_owned())
}

/// A mailbox and whether this computer holds its password.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "messages/types.ts")]
pub struct MailAccount {
    pub address: String,
    pub role: String,
    pub connected: bool,
}

/// A name and an address.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "messages/types.ts")]
pub struct Party {
    pub name: String,
    pub addr: String,
}

/// One row of the list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "messages/types.ts")]
pub struct MailSummary {
    pub uid: u32,
    pub from: Party,
    pub to: Vec<Party>,
    pub subject: String,
    /// RFC 3339, when the message has a date.
    pub date: Option<String>,
    pub seen: bool,
    /// The server's \Answered flag: someone replied from this or another client.
    pub answered: bool,
    pub snippet: String,
    /// `<id@host>` with brackets, for threading.
    pub message_id: Option<String>,
    pub in_reply_to: Option<String>,
    pub references: Vec<String>,
    pub has_attachments: bool,
}

/// A page of the list, newest first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "messages/types.ts")]
pub struct MailPage {
    pub items: Vec<MailSummary>,
    pub total: u32,
    pub page: u32,
    pub has_more: bool,
}

/// A file on a message. `part` is its place among the message's attachments (for `download`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "messages/types.ts")]
pub struct Attachment {
    pub part: u32,
    pub name: String,
    pub size: u32,
    /// The size in words: "512 B", "12 KB", "1.4 MB".
    #[serde(rename = "sizeText")]
    pub size_text: String,
    pub mime: String,
}

/// One message, opened. `body` is plain text. `html` is the message's HTML after cleaning
/// (scripts, forms, event handlers and anything that loads from the network removed): the page
/// only ever shows it inside `<iframe sandbox="" srcdoc>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "messages/types.ts")]
pub struct MailMessage {
    pub uid: u32,
    pub from: Party,
    pub to: Vec<Party>,
    pub cc: Vec<Party>,
    pub subject: String,
    pub date: Option<String>,
    pub body: String,
    #[serde(skip_serializing)]
    #[ts(skip)]
    pub html: Option<String>,
    /// The sealed document the page shows in its frame: `html` in a wrapper with a content policy
    /// (remote images only when this read allowed them). Absent when the message has no HTML.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub doc: Option<String>,
    /// True when remote images were replaced by a placeholder (the page offers "show images").
    pub remote_blocked: bool,
    pub attachments: Vec<Attachment>,
    /// The raw `text/calendar` part, when the message carries an invitation. Nothing renders it yet.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub invite_ics: Option<String>,
}

/// A file picked for sending (what the picker tells the page).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "messages/types.ts")]
pub struct Picked {
    pub path: String,
    pub name: String,
    pub size: u32,
    /// The size in words: "512 B", "12 KB", "1.4 MB".
    #[serde(rename = "sizeText")]
    pub size_text: String,
}

/// What `send` tells the page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "messages/types.ts")]
pub struct SendOutcome {
    /// False when the mail left but its copy could not be put in Sent.
    pub filed: bool,
    /// True when the mail was sent from a draft and the draft is still on the server (the delete failed, or the draft
    /// could not be told from another message). The mail is out either way.
    pub draft_kept: bool,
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

/// What a send asks for.
#[derive(Debug, Clone, Deserialize)]
pub struct SendRequest {
    pub address: String,
    pub to: Vec<String>,
    pub cc: Vec<String>,
    /// Blind copies: in the envelope, never in a header.
    #[serde(default)]
    pub bcc: Vec<String>,
    /// Where answers go when it is not the mailbox itself.
    #[serde(default)]
    pub reply_to: Option<String>,
    pub subject: String,
    pub body: String,
    /// The rich body, as the composer wrote it; cleaned before it is sent. `body` stays the plain-text alternative.
    #[serde(default)]
    pub html: Option<String>,
    /// The display name for the From header (from the mailbox's settings); the bare address when absent.
    #[serde(default)]
    pub from_name: Option<String>,
    pub in_reply_to: Option<u32>,
    /// The folder `in_reply_to` is in (INBOX when absent).
    pub in_reply_folder: Option<String>,
    /// Paths the picker returned (`attach_pick`); anything else is refused.
    pub attachments: Vec<String>,
    /// The server draft this message was made from: it is deleted after a successful send, and its thread headers are kept.
    #[serde(default)]
    pub replace: Option<super::draftsend::Replace>,
}
