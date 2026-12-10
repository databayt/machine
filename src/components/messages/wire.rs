use lettre::Message;

use super::model::{Creds, FolderRole, MailError, MailFolder};

/// One raw message off the server.
#[derive(Debug, Clone)]
pub struct Raw {
    pub uid: u32,
    pub seen: bool,
    pub answered: bool,
    /// The server's BODYSTRUCTURE says a file is attached (the list cannot tell from the first bytes).
    pub attach: bool,
    pub bytes: Vec<u8>,
}

/// A page of raw messages, newest first, and how many the folder holds.
#[derive(Debug, Clone, Default)]
pub struct RawPage {
    pub total: u32,
    pub items: Vec<Raw>,
    /// How long opening the session took and how long the fetch took (for the debug timing line).
    pub connect_ms: u32,
    pub fetch_ms: u32,
}

/// One folder's `(total, unseen)`, or why its STATUS failed.
pub type FolderStatus = (String, Result<(u32, u32), MailError>);

/// The IMAP wire. Each call opens, does one job, and closes; each is bounded by a timeout.
#[allow(async_fn_in_trait)]
pub trait Imap {
    /// LOGIN only: proves the password.
    async fn login(&self, c: &Creds) -> Result<(), MailError>;
    /// Every selectable folder (LIST), with its role.
    async fn folders(&self, c: &Creds) -> Result<Vec<MailFolder>, MailError>;
    /// One page of `folder`, newest first, each message's first bytes only. `criteria` is an IMAP
    /// SEARCH (see `search`); without it the page is the folder in order.
    async fn page(&self, c: &Creds, folder: &str, page: u32, criteria: Option<&str>) -> Result<RawPage, MailError>;
    /// One whole message; `mark_seen` sets `\Seen`.
    async fn fetch(&self, c: &Creds, folder: &str, uid: u32, mark_seen: bool) -> Result<Raw, MailError>;
    /// One session: LIST the folders, then `STATUS (MESSAGES UNSEEN)` each. A folder whose STATUS
    /// fails comes back as its error, so the caller can skip it. Rows are `(name, (total, unseen))`.
    async fn counts(&self, c: &Creds) -> Result<Vec<FolderStatus>, MailError>;
    /// `STATUS INBOX (UNSEEN)`.
    async fn unseen(&self, c: &Creds) -> Result<u32, MailError>;
    /// Sets or clears `\Seen`.
    async fn set_seen(&self, c: &Creds, folder: &str, uid: u32, seen: bool) -> Result<(), MailError>;
    /// Sets `\Answered`.
    async fn set_answered(&self, c: &Creds, folder: &str, uid: u32) -> Result<(), MailError>;
    /// Moves a message to the folder with `to` (found by LIST): UID MOVE, or COPY then delete.
    async fn move_to(&self, c: &Creds, folder: &str, uid: u32, to: FolderRole) -> Result<(), MailError>;
    /// Deletes a message for good (`\Deleted` then EXPUNGE of that uid).
    async fn remove(&self, c: &Creds, folder: &str, uid: u32) -> Result<(), MailError>;
    /// APPEND a copy to the Sent folder (found by LIST), flagged `\Seen`.
    async fn file_sent(&self, c: &Creds, raw: &[u8]) -> Result<(), MailError>;
}

/// The SMTP wire.
#[allow(async_fn_in_trait)]
pub trait Smtp {
    async fn send(&self, c: &Creds, message: Message) -> Result<(), MailError>;
}
