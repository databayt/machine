//! What the run ledger says about a support job, as one word. Moved from the page (`pure.ts`'s `jobTone`).

use serde::Serialize;
use ts_rs::TS;

/// Ok, failed, running or never run; a job that needs a person counts as failed.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "lowercase")]
pub enum JobTone {
    Ok,
    Fail,
    Run,
    #[default]
    None,
}

/// The tone of a run: `none` (or no status) is never run, a person-needed or failing status is red, a running one is blue.
#[must_use]
pub fn job_tone(status: &str, needs_human: bool) -> JobTone {
    if status == "none" || status.is_empty() {
        return JobTone::None;
    }
    let s = status.to_lowercase();
    if needs_human || ["fail", "error", "crash", "stale"].iter().any(|w| s.contains(w)) {
        JobTone::Fail
    } else if ["run", "start", "progress"].iter().any(|w| s.contains(w)) {
        JobTone::Run
    } else {
        JobTone::Ok
    }
}

#[cfg(test)]
#[path = "jobs_test.rs"]
mod tests;
