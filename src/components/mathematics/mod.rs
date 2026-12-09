//! mathematics — what you did, read from GitHub's own contribution counts.
//!
//! One read: `gh api graphql` for the signed-in person's contribution calendar of a year, with the totals GitHub counts by
//! its own rules (commits on the default branch with a linked email, issues and pull requests opened, reviews) and the
//! commit count per databayt repo. No shell: every argument is one vector entry, `gh` is found on the GUI-safe search dirs.
//! A missing or signed-out `gh` is a short code (`no-gh`, `not-signed-in`) the view turns into a hint, never a panic.

use std::{process::Stdio, time::Duration};

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use tokio::process::Command;

mod grid;

pub use grid::{Cell, Grid, MonthMark, build_weeks, grid, level_of, month_starts, today};

/// The organisation whose repos get a breakdown.
const ORG: &str = "databayt";
const TIMEOUT: Duration = Duration::from_secs(30);

const QUERY: &str = "query($from: DateTime!, $to: DateTime!) { viewer { login contributionsCollection(from: $from, to: $to) { \
contributionCalendar { weeks { contributionDays { date contributionCount } } } \
totalCommitContributions totalIssueContributions totalPullRequestContributions totalPullRequestReviewContributions \
commitContributionsByRepository(maxRepositories: 100) { repository { nameWithOwner owner { login } } contributions { totalCount } } } } }";

#[derive(Debug, thiserror::Error)]
pub enum WalletError {
    #[error("no-gh")]
    NoGh,
    #[error("not-signed-in")]
    NotSignedIn,
    #[error("{0}")]
    Run(String),
}

impl Serialize for WalletError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Day {
    pub date: String,
    pub count: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "mathematics/types.ts")]
pub struct RepoCount {
    pub repo: String,
    #[ts(type = "number")]
    pub count: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "mathematics/types.ts")]
pub struct Contributions {
    pub login: String,
    pub year: i32,
    /// The days GitHub counted; the page draws `grid`, so they stay here.
    #[serde(skip_serializing)]
    #[ts(skip)]
    pub days: Vec<Day>,
    /// The year as the graph draws it.
    pub grid: Grid,
    /// All the year's contributions: the sum of the days.
    #[ts(type = "number")]
    pub total: u64,
    #[ts(type = "number")]
    pub commits: u64,
    #[ts(type = "number")]
    pub issues: u64,
    #[ts(type = "number")]
    pub pull_requests: u64,
    #[ts(type = "number")]
    pub reviews: u64,
    /// Commit contributions per `databayt` repo, most first.
    pub repos: Vec<RepoCount>,
}

/// The `gh` command line for one year (UTC, whole year).
#[must_use]
pub fn argv(year: i32) -> Vec<String> {
    vec![
        "api".to_owned(),
        "graphql".to_owned(),
        "-f".to_owned(),
        format!("query={QUERY}"),
        "-f".to_owned(),
        format!("from={year}-01-01T00:00:00Z"),
        "-f".to_owned(),
        format!("to={year}-12-31T23:59:59Z"),
    ]
}

fn count(v: &Value) -> u64 {
    v.as_u64().unwrap_or(0)
}

/// Reads `gh api graphql`'s answer.
///
/// # Errors
/// One line when the answer is not a viewer's contributions (GraphQL errors are passed on).
pub fn parse(out: &str, year: i32) -> Result<Contributions, WalletError> {
    parse_on(out, year, &today())
}

/// [`parse`] with the day the grid stops at.
///
/// # Errors
/// As [`parse`].
pub fn parse_on(out: &str, year: i32, today: &str) -> Result<Contributions, WalletError> {
    let root: Value = serde_json::from_str(out.trim()).map_err(|_| WalletError::Run("GitHub's answer could not be read".to_owned()))?;
    if let Some(msg) = root.pointer("/errors/0/message").and_then(Value::as_str) {
        return Err(WalletError::Run(msg.to_owned()));
    }
    let viewer = root
        .pointer("/data/viewer")
        .filter(|v| v.is_object())
        .ok_or_else(|| WalletError::Run("GitHub did not answer with a profile".to_owned()))?;
    let c = &viewer["contributionsCollection"];
    let mut days = Vec::new();
    for week in c.pointer("/contributionCalendar/weeks").and_then(Value::as_array).into_iter().flatten() {
        for d in week["contributionDays"].as_array().into_iter().flatten() {
            if let Some(date) = d["date"].as_str() {
                days.push(Day { date: date.to_owned(), count: count(&d["contributionCount"]) });
            }
        }
    }
    let mut repos: Vec<RepoCount> = c["commitContributionsByRepository"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|r| r.pointer("/repository/owner/login").and_then(Value::as_str).is_some_and(|o| o.eq_ignore_ascii_case(ORG)))
        .filter_map(|r| {
            let name = r.pointer("/repository/nameWithOwner")?.as_str()?;
            Some(RepoCount { repo: name.to_owned(), count: count(&r["contributions"]["totalCount"]) })
        })
        .collect();
    repos.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.repo.cmp(&b.repo)));
    let total = days.iter().map(|d| d.count).sum();
    Ok(Contributions {
        login: viewer["login"].as_str().unwrap_or_default().to_owned(),
        year,
        grid: grid(&days, year, today),
        total,
        days,
        commits: count(&c["totalCommitContributions"]),
        issues: count(&c["totalIssueContributions"]),
        pull_requests: count(&c["totalPullRequestContributions"]),
        reviews: count(&c["totalPullRequestReviewContributions"]),
        repos,
    })
}

/// Whether `gh`'s stderr says nobody is signed in.
#[must_use]
pub fn signed_out(stderr: &str) -> bool {
    let s = stderr.to_lowercase();
    s.contains("gh auth login") || s.contains("not logged in") || s.contains("authentication required") || s.contains("bad credentials")
}

fn last_line(err: &[u8]) -> String {
    String::from_utf8_lossy(err).lines().rev().map(str::trim).find(|l| !l.is_empty()).unwrap_or("no output").to_owned()
}

async fn run(year: i32) -> Result<String, WalletError> {
    let dirs = crate::driver::search_dirs();
    let gh = crate::driver::find_binary("gh", &dirs).ok_or(WalletError::NoGh)?;
    let mut cmd = crate::quiet::hidden(Command::new(gh));
    cmd.args(argv(year)).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    if let Ok(path) = std::env::join_paths(&dirs) {
        cmd.env("PATH", path);
    }
    let out = tokio::time::timeout(TIMEOUT, cmd.output())
        .await
        .map_err(|_| WalletError::Run(format!("GitHub took more than {} s", TIMEOUT.as_secs())))?
        .map_err(|e| WalletError::Run(format!("could not run gh: {e}")))?;
    if out.status.success() {
        return Ok(String::from_utf8_lossy(&out.stdout).into_owned());
    }
    let err = String::from_utf8_lossy(&out.stderr).into_owned();
    Err(if signed_out(&err) { WalletError::NotSignedIn } else { WalletError::Run(last_line(err.as_bytes())) })
}

/// `contributions` — one year of the signed-in person's GitHub contributions.
#[tauri::command]
async fn contributions(year: i32) -> Result<Contributions, WalletError> {
    if !(2008..=2100).contains(&year) {
        return Err(WalletError::Run("that year is out of range".to_owned()));
    }
    parse(&run(year).await?, year)
}

/// `blank_grid` — the year's grid with no counts: what the graph shows while GitHub answers, or when it cannot.
#[tauri::command]
fn blank_grid(year: i32) -> Grid {
    grid(&[], year, &today())
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("mathematics").invoke_handler(tauri::generate_handler![contributions, blank_grid]).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
