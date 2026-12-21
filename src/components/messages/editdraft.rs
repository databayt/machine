//! A message opened from Drafts, ready to edit: who it goes to, its subject and text for the composer, the `Replace` that names
//! it on the server, and the thread headers it carries (kept when it is sent, so the answer threads under the message it
//! answers).

use mail_parser::MessageParser;
use serde::Serialize;
use ts_rs::TS;

use crate::profile::SecretStore;

use super::{
    drafts::Draft,
    draftsend::Replace,
    model::{FolderRole, MailError, Party, clean_folder},
    parse,
    service::{Imap, creds},
};

/// What the composer starts with for a draft, and which server draft it replaces.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "messages/types.ts")]
pub(super) struct EditDraft {
    pub draft: Draft,
    pub replace: Replace,
}

/// A draft's own headers: its Message-ID and what it answers.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub(super) struct Held {
    pub message_id: Option<String>,
    pub in_reply_to: Option<String>,
    pub references: Vec<String>,
}

/// The thread headers of a draft, with brackets.
#[must_use]
pub(super) fn held_of(raw: &[u8]) -> Held {
    let Some(m) = MessageParser::default().parse(raw) else {
        return Held::default();
    };
    Held {
        message_id: m.message_id().map(parse::bracket),
        in_reply_to: parse::bracket_all(m.in_reply_to()).pop(),
        references: parse::bracket_all(m.references()),
    }
}

/// Bare addresses on one line, the way the composer's To and Cc rows take them.
fn line(list: &[Party]) -> String {
    list.iter().map(|p| p.addr.trim()).filter(|a| !a.is_empty()).collect::<Vec<_>>().join(", ")
}

/// The composer's start for the draft at `uid`.
#[must_use]
pub(super) fn edit_of(address: &str, folder: &str, uid: u32, raw: &[u8]) -> EditDraft {
    let m = parse::open(uid, raw, false);
    EditDraft {
        draft: Draft { to: line(&m.to), cc: Some(line(&m.cc)).filter(|c| !c.is_empty()), subject: m.subject, body: m.body },
        replace: Replace { address: address.to_owned(), folder: folder.to_owned(), uid, message_id: held_of(raw).message_id },
    }
}

/// Opens the draft at `uid` for editing (without marking it read).
///
/// # Errors
/// `failed` when the folder is not a Drafts folder or the message is gone; `not_connected`, `bad_address`, `bad_password`,
/// `unreachable`.
pub(super) async fn open(store: &impl SecretStore, imap: &impl Imap, address: &str, folder: &str, uid: u32) -> Result<EditDraft, MailError> {
    let c = creds(store, address)?;
    let folder = clean_folder(folder)?;
    if !imap.folders(&c).await?.iter().any(|f| f.name == folder && f.role == FolderRole::Drafts) {
        return Err(MailError::Failed);
    }
    let raw = imap.fetch(&c, &folder, uid, false).await?;
    Ok(edit_of(&c.address, &folder, uid, &raw.bytes))
}

#[cfg(test)]
#[path = "editdraft_test.rs"]
mod tests;
