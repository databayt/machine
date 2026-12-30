//! The opened-issue queue (`GET /v1/issues`, databayt/kun#630): issues that wait for a free machine, run on one, or need a person.
//! Read only: GitHub's webhook fills the list and kun's `issue-worker.mjs` takes from it. The service sends the rows in order.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use super::service::{Service, ServiceError};

/// One issue on the queue, ready to draw.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "reports/types.ts", rename_all = "camelCase")]
pub struct WaitingIssue {
    pub repo: String,
    pub number: u32,
    pub title: String,
    pub author: String,
    /// `waiting`, `running`, `asks` (a person must answer) or `done`.
    pub state: String,
    pub why: String,
    /// The machine that holds it, while it runs.
    pub machine: Option<String>,
    /// Minutes until a machine may take it, 0 when it may now.
    pub minutes: u32,
}

/// The queue as the Issues screen draws it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "reports/types.ts", rename_all = "camelCase")]
pub struct Waiting {
    pub on: bool,
    pub issues: Vec<WaitingIssue>,
}

#[derive(Deserialize)]
struct Raw {
    now: u64,
    config: Option<RawConfig>,
    issues: Vec<RawIssue>,
}

#[derive(Deserialize)]
struct RawConfig {
    on: bool,
}

#[derive(Deserialize)]
struct RawIssue {
    repo: String,
    number: u32,
    title: String,
    author: String,
    state: String,
    #[serde(default)]
    why: String,
    by: Option<String>,
    ready_at: u64,
}

/// # Errors
/// When the text is not the queue's JSON.
pub fn parse_waiting(text: &str) -> Result<Waiting, String> {
    let raw: Raw = serde_json::from_str(text).map_err(|e| format!("the report service answered something unexpected: {e}"))?;
    let now = raw.now;
    let issues = raw
        .issues
        .into_iter()
        .map(|i| WaitingIssue {
            minutes: if i.state == "waiting" { u32::try_from(i.ready_at.saturating_sub(now).div_ceil(60)).unwrap_or(u32::MAX) } else { 0 },
            machine: if i.state == "running" { i.by } else { None },
            repo: i.repo,
            number: i.number,
            title: i.title,
            author: i.author,
            state: i.state,
            why: i.why,
        })
        .collect();
    Ok(Waiting { on: raw.config.is_some_and(|c| c.on), issues })
}

/// `waiting_issues` — the queue; empty and off on a computer that may not read it.
#[tauri::command]
pub(super) async fn waiting_issues() -> Result<Waiting, String> {
    let Some(svc) = Service::connect().await else { return Ok(Waiting::default()) };
    match svc.send(svc.get("issues")).await {
        Ok(r) => parse_waiting(&r.text().await.map_err(|e| e.without_url().to_string())?),
        Err(ServiceError::Forbidden | ServiceError::NotFound) => Ok(Waiting::default()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
#[path = "waiting_test.rs"]
mod tests;
