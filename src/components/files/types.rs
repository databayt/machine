use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, thiserror::Error)]
pub enum FilesError {
    #[error("refused: {0} is outside ~/.claude and the repos folder")]
    Outside(String),
    #[error("not found: {0}")]
    NotFound(String),
    #[error("not a folder: {0}")]
    NotDir(String),
    #[error("not a file: {0}")]
    NotFile(String),
    #[error("{0}")]
    Io(String),
}

impl Serialize for FilesError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// A top-level folder of the column view.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "files/types.ts")]
pub struct Root {
    /// `.claude` or `repos`.
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "files/types.ts")]
pub enum EntryKind {
    Dir,
    File,
}

/// One row of a folder.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "files/types.ts")]
pub struct FileEntry {
    pub name: String,
    pub kind: EntryKind,
    #[ts(type = "number")]
    pub size: u64,
    /// Seconds since the epoch; 0 when unknown.
    #[ts(type = "number")]
    pub modified: u64,
    /// A symlink that leaves the sandbox: shown, never opened.
    pub blocked: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "files/types.ts")]
pub enum ContentKind {
    Text,
    Image,
    Binary,
}

/// What a file holds. `content` is the text, or the image as base64; empty for binary.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "files/types.ts")]
pub struct FileData {
    pub kind: ContentKind,
    pub content: String,
    /// `image/png`, … for images; empty otherwise.
    pub mime: String,
    #[ts(type = "number")]
    pub size: u64,
}

/// One path the person may tag with `@`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "files/types.ts")]
pub struct PathMatch {
    /// The absolute path (a symlink under its own path).
    pub path: String,
    /// What the person would see, in the form they typed: `~/machine/`, `src/components/`; a folder's ends with a separator.
    pub shown: String,
    pub dir: bool,
}

/// Where a source lives.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "files/types.ts")]
pub enum SourceKind {
    Disk,
    Cloud,
}

/// A place `@` can reference: the home folder, the disk, a synced cloud folder, the company archive.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "files/types.ts")]
pub struct Source {
    /// `home`, `disk`, `drive`, `icloud`, `archive`, or a short lowercase slug (`dropbox`, `onedrive-2`).
    pub id: String,
    /// The service name only, never an account.
    pub name: String,
    pub kind: SourceKind,
}
