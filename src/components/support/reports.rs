//! support/reports — the user reports on GitHub (`report`-labelled issues across databayt), by where the human gate has them.
//!
//! Labels are kun's (`src/lib/report/labels.ts`, the `report` skill): `accepted` is a person's yes; the fix lane then adds
//! `status:in-progress` (and `status:review` when it is done and waits for the lead). So: `open` = not accepted yet (any lane);
//! `accepted` = accepted and not yet being worked; `fixing` = accepted with `status:in-progress` or `status:review`.

use std::{process::Stdio, time::Duration};

use serde_json::Value;
use tokio::process::Command;

use super::{help_types::Report, types::SupportError, validation::valid_issue_url};

const TIMEOUT: Duration = Duration::from_secs(25);
const LIMIT: &str = "100";

/// The states of the reports tabs.
pub const STATES: [&str; 3] = ["open", "accepted", "fixing"];

/// The lane of a report: the first label of the list that is present, else `legacy` (a bare `report`).
fn lane_of(labels: &[String]) -> &'static str {
    [("accepted", "accepted"), ("verified-report", "verified"), ("team", "team"), ("needs-human", "needs-human"), ("low-confidence", "low-confidence")]
        .iter()
        .find(|(l, _)| labels.iter().any(|x| x == l))
        .map_or("legacy", |(_, lane)| lane)
}

fn rank(lane: &str) -> u8 {
    ["accepted", "verified", "team", "needs-human", "low-confidence", "legacy"].iter().position(|l| *l == lane).map_or(9, |i| u8::try_from(i).unwrap_or(9))
}

/// `gh search issues … --json number,title,repository,labels,createdAt,url` as the reports of `state` (oldest first within a lane).
///
/// # Errors
/// On a state that is not one of [`STATES`].
pub fn parse_reports(text: &str, state: &str) -> Result<Vec<Report>, SupportError> {
    if !STATES.contains(&state) {
        return Err(SupportError::Bad(format!("unknown report state `{state}`")));
    }
    let Some(Value::Array(rows)) = serde_json::from_str::<Value>(text).ok() else { return Ok(Vec::new()) };
    let mut out: Vec<Report> = rows
        .iter()
        .filter_map(|r| {
            let labels: Vec<String> = r.get("labels")?.as_array()?.iter().filter_map(|l| l.get("name").and_then(Value::as_str).map(str::to_owned)).collect();
            let has = |n: &str| labels.iter().any(|l| l == n);
            let working = has("status:in-progress") || has("status:review");
            let keep = match state {
                "open" => !has("accepted"),
                "accepted" => has("accepted") && !working,
                _ => has("accepted") && working,
            };
            if !keep {
                return None;
            }
            let url = r.get("url")?.as_str()?.to_owned();
            let repo = r.get("repository").and_then(|x| x.get("name").and_then(Value::as_str).or_else(|| x.get("nameWithOwner").and_then(Value::as_str)?.rsplit('/').next()))?;
            if !valid_issue_url(&url) {
                return None;
            }
            Some(Report {
                repo: repo.to_owned(),
                number: u32::try_from(r.get("number")?.as_u64()?).ok()?,
                title: r.get("title").and_then(Value::as_str).unwrap_or_default().chars().take(200).collect(),
                url,
                created_at: r.get("createdAt").and_then(Value::as_str).map(str::to_owned),
                lane: lane_of(&labels).to_owned(),
            })
        })
        .collect();
    out.sort_by(|a, b| rank(&a.lane).cmp(&rank(&b.lane)).then_with(|| a.created_at.cmp(&b.created_at)).then_with(|| a.repo.cmp(&b.repo)).then_with(|| a.number.cmp(&b.number)));
    Ok(out)
}

/// Runs the one fixed `gh` search; the state only filters what it printed.
///
/// # Errors
/// When `gh` is missing, fails or is too slow, or the state is unknown.
pub(super) async fn reports_of(state: &str) -> Result<Vec<Report>, SupportError> {
    if !STATES.contains(&state) {
        return Err(SupportError::Bad(format!("unknown report state `{state}`")));
    }
    let dirs = crate::driver::search_dirs();
    let bin = crate::driver::find_binary("gh", &dirs).ok_or_else(|| SupportError::Run("gh is not installed".to_owned()))?;
    let mut cmd = crate::quiet::hidden(Command::new(bin));
    cmd.args(["search", "issues", "--owner", "databayt", "--label", "report", "--state", "open", "--limit", LIMIT, "--json", "number,title,repository,labels,createdAt,url"])
        .env("PATH", crate::driver::run_path(&dirs))
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .env("NO_COLOR", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let out = tokio::time::timeout(TIMEOUT, cmd.output())
        .await
        .map_err(|_| SupportError::Run("gh took too long".to_owned()))?
        .map_err(|e| SupportError::Run(format!("gh could not start: {e}")))?;
    if !out.status.success() {
        let why = String::from_utf8_lossy(&out.stderr);
        return Err(SupportError::Run(why.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("gh failed").trim().chars().take(200).collect()));
    }
    parse_reports(&String::from_utf8_lossy(&out.stdout), state)
}
