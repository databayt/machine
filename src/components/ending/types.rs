use serde::Serialize;
use ts_rs::TS;

/// What kind of thing proves the work.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "ending/types.ts", rename_all = "lowercase")]
pub enum ProofKind {
    /// A commit found in the clone.
    Commit,
    /// Files the run changed that are there now.
    Files,
    /// A test, lint or build command and how it ended.
    Check,
    /// An issue or release the run opened.
    Link,
}

/// One row of proof.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "ending/types.ts")]
pub struct Proof {
    pub kind: ProofKind,
    /// The commit's subject, the file names, the command or the address.
    pub text: String,
    /// The repo a commit is in.
    pub repo: Option<String>,
    /// The short sha of a commit.
    pub sha: Option<String>,
    /// How many files a `files` row stands for; 1 for every other row.
    pub count: u32,
    /// A check that failed, or a commit that is not on the remote yet, is not ok.
    pub ok: bool,
}

/// Who said an item is open.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "ending/types.ts", rename_all = "lowercase")]
pub enum OpenFrom {
    /// The run itself: a check that failed.
    Run,
    /// The agent's closing block.
    Agent,
}

/// One thing left to do.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "ending/types.ts")]
pub struct OpenItem {
    pub text: String,
    pub from: OpenFrom,
}

/// One file a run changed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "ending/types.ts")]
pub struct FileChange {
    pub name: String,
    pub path: String,
    #[ts(type = "number")]
    pub added: usize,
    #[ts(type = "number")]
    pub removed: usize,
    /// The run made it.
    pub made: bool,
}

/// How a run ended, ready to draw.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "ending/types.ts")]
pub struct Ending {
    pub proof: Vec<Proof>,
    /// The files behind the `files` row.
    pub files: Vec<FileChange>,
    /// Whether they can be put back: every edit is known and none of it was committed.
    pub can_undo: bool,
    /// They were put back.
    pub undone: bool,
    pub open: Vec<OpenItem>,
    pub next: Option<String>,
    /// Whether an open item may become an issue: never in a private chat.
    pub can_file: bool,
    /// The ending in one spoken sentence, English and Arabic.
    pub say_en: String,
    pub say_ar: String,
}

/// A person an open item can be given to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "ending/types.ts")]
pub(super) struct Owner {
    pub login: String,
    pub name: String,
}

/// An issue that may already say the same.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "ending/types.ts")]
pub(super) struct Same {
    pub url: String,
    pub title: String,
}

/// What pressing File would send, shown before it is sent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "ending/types.ts")]
pub(super) struct Draft {
    pub title: String,
    pub body: String,
    pub repo: String,
    pub repos: Vec<String>,
    pub owner: String,
    pub owners: Vec<Owner>,
    pub same: Vec<Same>,
}

/// The issue an open item became.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "ending/types.ts")]
pub(super) struct Filed {
    pub url: String,
    /// It was there already: nothing new was opened.
    pub existed: bool,
}

/// Why an item could not be filed.
#[derive(Debug, thiserror::Error)]
pub enum EndingError {
    #[error("this chat is private, so nothing in it can become an issue")]
    Private,
    #[error("this chat's ending is no longer open; ask again to get a new one")]
    Gone,
    #[error("{0} was changed again after this, so nothing was undone")]
    Changed(String),
    #[error("{0}")]
    Invalid(&'static str),
    #[error("kun's issue script is not on this computer")]
    NoScript,
    #[error("could not file it: {0}")]
    Failed(String),
}

impl Serialize for EndingError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
