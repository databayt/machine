//! The stable error codes mail hands the page. The text never carries a password or a message.

use serde::Serialize;

/// Stable codes for the page. The text never carries a password or a message.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum MailError {
    #[error("bad_password")]
    BadPassword,
    /// The SMTP server refused the sending login (the IMAP one is `BadPassword`).
    #[error("send_password")]
    SendPassword,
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
    /// The draft being sent is no longer the one that was opened (moved, replaced or removed on the server).
    #[error("draft_changed")]
    DraftChanged,
}

impl MailError {
    /// The code the page switches on.
    #[must_use]
    pub fn code(self) -> &'static str {
        match self {
            Self::BadPassword => "bad_password",
            Self::SendPassword => "send_password",
            Self::Unreachable => "unreachable",
            Self::NotConnected => "not_connected",
            Self::BadAddress => "bad_address",
            Self::TooLarge => "too_large",
            Self::Empty => "empty",
            Self::Rejected => "rejected",
            Self::Store => "store",
            Self::Failed => "failed",
            Self::DraftChanged => "draft_changed",
        }
    }
}

impl Serialize for MailError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(self.code())
    }
}
