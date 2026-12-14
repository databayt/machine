use serde::{Deserialize, Serialize};

use super::GateError;

/// The longest prompt `record` takes, in bytes.
pub const MAX_RAW: usize = 20_000;

/// How many assumptions a line keeps, and the longest one in bytes.
pub const MAX_ASSUMPTIONS: usize = 8;

pub const MAX_ASSUMPTION: usize = 300;

/// The longest a stage may take, in ms: a larger value is a bug or a clock jump, not a stage.
pub const MAX_STAGE_MS: u64 = 600_000;

/// How long each stage before the send took, in whole ms. Local only: it never reaches the hub.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Stages {
    pub load: u64,
    pub gate: u64,
    /// Absent when the text was not refined.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refine: Option<u64>,
    pub enhance: u64,
}

impl Stages {
    /// Each value held to [`MAX_STAGE_MS`].
    #[must_use]
    pub fn clamped(self) -> Self {
        let c = |v: u64| v.min(MAX_STAGE_MS);
        Self { load: c(self.load), gate: c(self.gate), refine: self.refine.map(c), enhance: c(self.enhance) }
    }
}

/// One prompt as the page sees it and as the ledger keeps it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Line {
    pub id: String,
    /// ISO time stamped by `record`; hashed byte for byte, never reformatted.
    pub ts: String,
    /// `typed` or `voice`.
    pub source: String,
    pub raw: String,
    pub corrected: String,
    pub enhanced: String,
    pub dept: Option<String>,
    pub score: f64,
    pub margin: f64,
    pub route: Option<String>,
    pub agent: Option<String>,
    pub lane: Option<String>,
    pub skills: Vec<String>,
    pub repo: Option<String>,
    /// The formula id the gate matched; old lines have none.
    pub formula: Option<String>,
    /// The sub-department of the used department the gate picked; old lines have none.
    pub sub: Option<String>,
    pub session_id: Option<String>,
    /// The category the gate matched; old lines have none.
    pub category: Option<String>,
    /// What the gate assumed to fill the gaps (at most 8, 300 bytes each); old lines have none.
    pub assumptions: Vec<String>,
    /// A repo the person named in the prompt; wire name `repoNamed`.
    pub repo_named: Option<String>,
    /// The text was rewritten by refine (the model) before the send; old lines have none.
    pub refined: bool,
    /// `pending` | `ok` | `fail` | `fallback`.
    pub outcome: String,
    pub ms: u64,
    /// Per-stage timing before the send (the run's own time is `ms`); local only, old lines have none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stages: Option<Stages>,
    /// The intent lane of a first message (`ask`, `fix`, ...; not `lane`, the engine's); local only, never uploaded.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub intent: Option<String>,
    pub synced: bool,
    /// sha256 of author + "\n" + ts + "\n" + raw.
    pub hash: String,
}

/// A file line: the kind says which.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[allow(clippy::large_enum_variant)] // one prompt line next to two small markers; boxing would only clutter the readers
#[serde(tag = "k")]
pub enum Entry {
    #[serde(rename = "line")]
    Line(Line),
    #[serde(rename = "finish")]
    Finish {
        id: String,
        outcome: String,
        ms: u64,
        #[serde(default, rename = "sessionId")]
        session_id: Option<String>,
        /// The run's trace: local only, never uploaded (see `sync::upload_of`, which builds from the
        /// folded `Line` and so cannot carry it). Capped at [`MAX_TRACE`] bytes.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        trace: Option<serde_json::Value>,
    },
    /// The person undid an autocorrect. Local only: the folded ledger and the upload never see it.
    #[serde(rename = "reject")]
    Reject {
        at: u64,
        from: String,
        to: String,
        /// `typed` or `voice`.
        source: String,
    },
    /// A dictated word was edited before the send. Local only.
    #[serde(rename = "edit")]
    Edit {
        at: u64,
        heard: String,
        sent: String,
        dept: String,
    },
    #[serde(rename = "synced")]
    Synced {
        id: String,
        rev: u32,
        /// `accepted` or `rejected`.
        result: String,
        #[serde(default)]
        reason: Option<String>,
    },
}

/// A prompt after folding: its line plus what the sync needs.
#[derive(Debug, Clone, PartialEq)]
pub struct Folded {
    pub line: Line,
    /// How many `finish` lines were folded in: the revision the next upload carries.
    pub rev: u32,
    /// The hub refused it: never retried.
    pub rejected: bool,
}

/// The most a `finish` trace may weigh once serialized, in bytes.
pub const MAX_TRACE: usize = 32 * 1024;

/// The longest word or phrase a `reject` / `edit` line keeps, in bytes.
pub const MAX_WORD: usize = 200;

/// A `reject` line, checked: both words non-empty and different, the source typed or voice.
///
/// # Errors
/// On an empty or oversized word, equal words, or another source.
pub fn reject_entry(at: u64, from: &str, to: &str, source: &str) -> Result<Entry, GateError> {
    let (from, to) = (from.trim(), to.trim());
    if from.is_empty() || to.is_empty() || from.len() > MAX_WORD || to.len() > MAX_WORD || from == to {
        return Err(GateError::Invalid("a reject is two different words of 1 to 200 bytes"));
    }
    if !matches!(source, "typed" | "voice") {
        return Err(GateError::Invalid("the source is typed or voice"));
    }
    Ok(Entry::Reject { at, from: from.to_owned(), to: to.to_owned(), source: source.to_owned() })
}

/// An `edit` line, checked: heard and sent non-empty and different, the dept a plain id.
///
/// # Errors
/// On an empty or oversized word, equal words, or a bad department.
pub fn edit_entry(at: u64, heard: &str, sent: &str, dept: &str) -> Result<Entry, GateError> {
    let (heard, sent) = (heard.trim(), sent.trim());
    if heard.is_empty() || sent.is_empty() || heard.len() > MAX_WORD || sent.len() > MAX_WORD || heard == sent {
        return Err(GateError::Invalid("an edit is two different words of 1 to 200 bytes"));
    }
    let dept_ok = !dept.is_empty() && dept.len() <= 40 && dept.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    if !dept_ok {
        return Err(GateError::Invalid("the department is invalid"));
    }
    Ok(Entry::Edit { at, heard: heard.to_owned(), sent: sent.to_owned(), dept: dept.to_owned() })
}

/// A trace held to [`MAX_TRACE`]: an oversized one is dropped, not truncated into broken JSON.
#[must_use]
pub fn bounded_trace(trace: Option<serde_json::Value>) -> Option<serde_json::Value> {
    trace.filter(|v| !v.is_null() && serde_json::to_string(v).is_ok_and(|s| s.len() <= MAX_TRACE))
}

const OUTCOMES: [&str; 4] = ["pending", "ok", "fail", "fallback"];

/// Whether `outcome` is one the ledger knows.
#[must_use]
pub fn valid_outcome(outcome: &str) -> bool {
    OUTCOMES.contains(&outcome)
}
