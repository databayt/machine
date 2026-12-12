use serde::Serialize;
use ts_rs::TS;

#[derive(Debug, thiserror::Error)]
pub enum JobsError {
    #[error("kun engine not on this Mac")]
    NoEngine,
    #[error("this copy of kun is older: update it to see the jobs")]
    Older,
    #[error("that job key is not valid")]
    BadKey,
    #[error("no job with that key")]
    NotFound,
    #[error("the time must be HH:MM, 00:00 to 23:59")]
    BadTime,
    #[error("that job does not offer this action")]
    NotAllowed,
    #[error("{0}")]
    Run(String),
}

impl Serialize for JobsError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// One scheduled job, as `jobs.mjs list --json` reports it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "jobs/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub key: String,
    /// `launchd`, `hermes`, `gh` or `cf` (anything else is kept as written).
    pub platform: String,
    pub repo: String,
    pub owner: String,
    pub schedule: String,
    pub cron: Option<String>,
    /// The next run (ISO), when it is known.
    pub next: Option<String>,
    /// The daily time a launchd job fires (`HH:MM`), when kun reports it; absent on older kun.
    pub time: Option<String>,
    pub purpose: String,
    /// One of [`STATES`].
    pub state: String,
    pub why: String,
    pub needs_human: bool,
    pub last_ok: Option<String>,
    pub issue: Option<String>,
    pub label: Option<String>,
    pub logs: Option<String>,
    pub paused: bool,
    /// A subset of [`ACTIONS`], in that order.
    pub actions: Vec<String>,
}

/// The jobs. `available` is false for a missing or older kun and for a failed read: the page offers nothing.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "jobs/types.ts")]
pub struct JobList {
    pub available: bool,
    pub jobs: Vec<Job>,
    pub error: Option<String>,
}

impl JobList {
    #[must_use]
    pub fn unavailable(error: Option<String>) -> Self {
        Self {
            available: false,
            jobs: Vec::new(),
            error,
        }
    }
}
