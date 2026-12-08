use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// The most files one submission may carry.
pub const MAX_FILES: usize = 20;

/// One file named in the upload request.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "tasks/types.ts")]
pub struct UploadFile {
    pub name: String,
    #[ts(type = "number")]
    pub size: u64,
    pub content_type: String,
}

/// POST `/api/machine/upload`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "tasks/types.ts")]
pub struct UploadRequest {
    /// The task, `databayt/<repo>#<n>`.
    pub id: String,
    pub files: Vec<UploadFile>,
}

/// Where one file goes: the object key, the presigned link to `PUT` it to, and the link it will
/// be public at.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "tasks/types.ts")]
pub struct UploadTarget {
    pub name: String,
    pub key: String,
    pub put_url: String,
    pub public_url: String,
    pub content_type: String,
}

/// The answer to the upload request.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "tasks/types.ts")]
pub struct UploadResponse {
    pub uploads: Vec<UploadTarget>,
}

/// What the chat is told while a submission runs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[ts(export, export_to = "tasks/types.ts")]
pub enum SubmitEvent {
    /// The upload links are in; `count` files follow.
    Prepared { count: u32 },
    /// Bytes of file `index` (0-based) sent so far.
    Progress {
        index: u32,
        count: u32,
        name: String,
        #[ts(type = "number")]
        sent: u64,
        #[ts(type = "number")]
        total: u64,
    },
    /// One file is up and hashed.
    Uploaded { index: u32, count: u32, name: String, url: String },
    /// Every file is up; the receipt is being posted.
    Posting,
}

/// A file the person chose, checked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Picked {
    pub path: PathBuf,
    pub file: UploadFile,
}

/// What a submission carries besides the files.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Notes {
    pub driver: String,
    pub model: String,
    pub duration_ms: u64,
    pub summary: String,
    pub next: Option<String>,
    pub formula: Option<String>,
    pub stage: Option<String>,
    /// Short sha and subject of the commits that name the task, from the task's local clones.
    pub commits: Vec<String>,
}
