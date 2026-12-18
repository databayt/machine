use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, thiserror::Error)]
pub enum LongError {
    #[error("this copy of kun is older: update it to go long")]
    Older,
    #[error("could not find kun's folder: {0}")]
    NoKun(String),
    #[error("the GitHub command line is not on this computer")]
    NoGh,
    #[error("that task id is not valid")]
    BadTask,
    #[error("the task has no title to use as the goal")]
    NoGoal,
    #[error("a long run needs its goal in words, 2,000 characters at most")]
    BadGoal,
    #[error("a long run needs a repo that is on this computer")]
    BadRepo,
    #[error("private work never goes to a free model: set the plan to yours, or as in Settings")]
    PrivateFree,
    #[error("a long run with this goal is already open in that repo")]
    SameGoal,
    #[error("a long run for this issue already exists")]
    Exists,
    #[error("no long run with that number")]
    NotFound,
    #[error("{0}")]
    Task(String),
    #[error("{0}")]
    Run(String),
}

impl Serialize for LongError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

// ---------------------------------------------------------------- the answers the page gets

/// One line of a run's plan.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "long/types.ts")]
pub struct LongStep {
    pub text: String,
    pub done: bool,
}

/// One long run, from kun's `status --json`. The agent and the labels are left out on purpose: where a run
/// executes is never shown.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "long/types.ts")]
pub struct LongRun {
    /// The child issue's number.
    pub n: u32,
    pub repo: String,
    pub title: String,
    pub url: String,
    pub running: bool,
    pub paused: bool,
    /// The last step's time (ISO), when there is one.
    pub last: Option<String>,
    /// The issue this run is for, `databayt/<repo>#<n>`.
    pub parent: Option<String>,
    /// The run is private (client data): kun keeps it on Claude.
    #[serde(rename = "private")]
    #[ts(rename = "private")]
    pub is_private: bool,
    pub steps: Vec<LongStep>,
    pub done: u32,
    pub total: u32,
}

/// The open runs. `available` is false for an older kun, a missing tool or a failed read: the page offers nothing.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "long/types.ts")]
pub struct LongList {
    pub available: bool,
    pub runs: Vec<LongRun>,
    pub error: Option<String>,
}

impl LongList {
    #[must_use]
    pub fn unavailable(error: Option<String>) -> Self {
        Self { available: false, runs: Vec::new(), error }
    }
}

/// Which plan the chat runs on, as its select says it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Pay {
    Free,
    Paid,
}

/// A goal typed in the chat, checked: one line of words, and a repo of this computer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TypedGoal {
    pub goal: String,
    pub repo: String,
    pub private: bool,
    pub pay: Option<Pay>,
}

/// A run that was just filed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "long/types.ts")]
pub struct LongStarted {
    pub url: String,
    pub number: u32,
}
