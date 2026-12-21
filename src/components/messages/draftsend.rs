//! Sending a message that was opened from a Drafts folder: which server draft it came from, how that draft is told from any
//! other message before anything is trusted from it, and its removal once the mail is out.
//!
//! The draft is named by folder, uid and Message-ID. A uid is only a place in a folder, so before the thread headers are
//! copied and again before the delete the draft is read back and its Message-ID compared: a mailbox that changed in between
//! (a job replaced the draft, another client moved it) never costs another message.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::profile::SecretStore;

use super::{
    editdraft::{Held, held_of},
    model::{FolderRole, MailError, clean_folder},
    service::{Imap, creds},
};

/// The server draft a message is sent from.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "messages/types.ts", rename_all = "camelCase")]
pub struct Replace {
    /// The mailbox the draft is in (the message may be sent from another one).
    pub address: String,
    /// The server's name of the Drafts folder.
    pub folder: String,
    pub uid: u32,
    /// `<id@host>` as it was when the draft was opened. Without one nothing can be checked, so nothing is deleted.
    #[serde(default)]
    pub message_id: Option<String>,
}

/// Reads the draft back. `Some` is the draft that was opened; `None` is a draft that has no Message-ID to check.
///
/// # Errors
/// `draft_changed` when the folder is not a Drafts folder, the uid is gone, or another message sits there now; `not_connected`,
/// `bad_address`, `bad_password`, `unreachable`.
pub(super) async fn verify(store: &impl SecretStore, imap: &impl Imap, r: &Replace) -> Result<Option<Held>, MailError> {
    let c = creds(store, &r.address)?;
    let folder = clean_folder(&r.folder).map_err(|_| MailError::DraftChanged)?;
    let is_drafts = imap.folders(&c).await?.iter().any(|f| f.name == folder && f.role == FolderRole::Drafts);
    if !is_drafts {
        return Err(MailError::DraftChanged);
    }
    let raw = imap.fetch(&c, &folder, r.uid, false).await.map_err(|e| if e == MailError::Failed { MailError::DraftChanged } else { e })?;
    let held = held_of(&raw.bytes);
    match (r.message_id.as_deref(), held.message_id.as_deref()) {
        (None, _) => Ok(None),
        (Some(want), Some(have)) if want == have => Ok(Some(held)),
        _ => Err(MailError::DraftChanged),
    }
}

/// Deletes the draft after a send, if it is still the one that was opened. False when it was left: the delete failed, the
/// mailbox changed, or the draft had no Message-ID. The mail is out in every case.
pub(super) async fn remove(store: &impl SecretStore, imap: &impl Imap, r: &Replace) -> bool {
    let Ok(Some(_)) = verify(store, imap, r).await else {
        return false;
    };
    let (Ok(c), Ok(folder)) = (creds(store, &r.address), clean_folder(&r.folder)) else {
        return false;
    };
    imap.remove(&c, &folder, r.uid).await.is_ok()
}

#[cfg(test)]
#[path = "draftsend_test.rs"]
mod tests;
