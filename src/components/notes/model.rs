//! Wire shapes of the kun notes API (`src/lib/contract.ts`), the local sync index, and the
//! shapes the page sees. Keep the wire shapes in step with the contract.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::network::api::ApiError;

#[derive(Debug, thiserror::Error)]
pub enum NotesError {
    #[error(transparent)]
    Api(#[from] ApiError),
    #[error("{0}")]
    Invalid(&'static str),
    #[error("{0}")]
    Io(String),
    #[error("note not found: {0}")]
    NotFound(String),
}

impl Serialize for NotesError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// A note as the server lists it. A tombstone has `deleted: true`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteMeta {
    pub path: String,
    pub hash: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub department: Option<String>,
    pub updated_at: String,
    #[serde(default)]
    pub deleted: bool,
}

/// `NoteMeta` plus the text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NoteDoc {
    #[serde(flatten)]
    pub meta: NoteMeta,
    #[serde(default)]
    pub body: String,
}

/// `GET /api/machine/notes?since=…`
#[derive(Debug, Clone, Deserialize)]
pub struct NotesResponse {
    pub notes: Vec<NoteMeta>,
    pub now: String,
    #[serde(default)]
    pub more: bool,
}

/// `GET /api/machine/notes?path=…`
#[derive(Debug, Clone, Deserialize)]
pub struct NoteResponse {
    pub note: NoteDoc,
}

/// `POST /api/machine/notes`
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PutNote<'a> {
    pub path: &'a str,
    pub body: &'a str,
    pub base_hash: Option<&'a str>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub deleted: bool,
}

/// The 200 answer of `POST /api/machine/notes`.
#[derive(Debug, Clone, Deserialize)]
pub struct PutNoteResponse {
    #[allow(dead_code, reason = "part of the wire shape; only a 2xx reaches here")]
    #[serde(default)]
    pub ok: bool,
    pub note: NoteMeta,
}

/// `<notes folder>/.sync.json`: where the last pull stopped and the hash each file had when it
/// last matched the server.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SyncIndex {
    #[serde(default)]
    pub cursor: Option<String>,
    #[serde(default)]
    pub files: BTreeMap<String, String>,
}

/// One note file on this computer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "notes/types.ts")]
pub struct NoteFile {
    /// Relative to the notes folder, `/`-separated, ends in `.md`.
    pub path: String,
    pub title: String,
    /// The first line of text after the title, collapsed, at most 120 characters; empty when there is none.
    pub preview: String,
    /// File modification time, RFC 3339 UTC.
    pub updated_at: String,
    /// Front matter `mail:`, a Message-ID.
    pub mail: Option<String>,
    /// Front matter `event:`, a calendar UID.
    pub event: Option<String>,
    /// A copy kept because two people edited the same note.
    pub conflict: bool,
}

/// What one sync did.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "notes/types.ts")]
pub struct SyncReport {
    /// Files written here from the server (new, changed, or restored).
    pub pulled: u32,
    /// Notes and deletions sent to the server.
    pub pushed: u32,
    /// Files removed here because someone deleted the note.
    pub deleted: u32,
    /// Paths of the conflict copies made.
    pub conflicts: Vec<String>,
    /// RFC 3339 UTC.
    pub at: String,
}

impl SyncReport {
    /// Whether the folder on disk changed under the person's hands.
    #[must_use]
    pub fn changed_here(&self) -> bool {
        self.pulled > 0 || self.deleted > 0 || !self.conflicts.is_empty()
    }
}
