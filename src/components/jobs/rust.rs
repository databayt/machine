//! jobs — every scheduled job databayt runs (launchd, hermes, GitHub Actions, Cloudflare crons), listed with its
//! health and operated from Settings. This side only asks kun's `jobs.mjs` to list, run, pause, resume and show a log.
//!
//! Safety, in one place:
//! - No shell: argv only, `node` found on the GUI-safe search dirs, a key is ONE argv element.
//! - The script's source is read first and nothing runs unless it carries the contract marker.
//! - A key is checked against a strict pattern AND against a fresh `list` before any action; the action must be one
//!   the row itself offers. The page names a key and a verb and nothing else.
//! - Unknown or failed falls to the safe side: an unreadable list offers nothing, an unknown state reads as unknown.

use std::{
    path::{Path, PathBuf},
    time::Duration,
};

use serde::Serialize;
use serde_json::Value;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use ts_rs::TS;

use crate::{
    pack,
    server::{Call, Program, RunOut, Runner, SystemRunner},
};

/// kun's script, relative to its checkout.
pub const SCRIPT: &str = ".claude/scripts/jobs.mjs";
/// The marker line the script carries while its output keeps this shape.
pub const MARKER: &str = "jobs.mjs contract v1";
/// Listing probes GitHub and launchd: give it time, but not forever.
pub const LIST_TIMEOUT: Duration = Duration::from_secs(20);
/// Run, pause and resume.
pub const ACT_TIMEOUT: Duration = Duration::from_mins(1);
/// The log tail the page asks for by default, and the most it may ask.
pub const LOG_DEFAULT: u32 = 80;
pub const LOG_MAX: u32 = 500;
/// The longest key kun makes is far shorter; this is the ceiling.
const KEY_MAX: usize = 160;
/// The longest log text handed to the page, in bytes.
const LOG_BYTES: usize = 200 * 1024;

/// What a job can be asked to do, as the script names it.
pub const ACTIONS: [&str; 4] = ["run", "pause", "resume", "log"];
/// The states the page draws; anything else reads as `unknown`.
pub const STATES: [&str; 7] = ["ok", "warn", "red", "stale", "paused", "running", "unknown"];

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

// ---------------------------------------------------------------- pure

/// Whether this `jobs.mjs` is the one whose output this module reads.
#[must_use]
pub fn source_is_new(source: &str) -> bool {
    source.contains(MARKER)
}

/// A key is one to 160 characters of letters, digits and `: . _ / - [ ] *` and spaces, starting with a letter or a
/// digit (so it can never read as an option).
#[must_use]
pub fn valid_key(key: &str) -> bool {
    let mut chars = key.chars();
    chars.next().is_some_and(|c| c.is_ascii_alphanumeric())
        && key.len() <= KEY_MAX
        && key.chars().all(|c| {
            c.is_ascii_alphanumeric()
                || matches!(c, ':' | '.' | '_' | '/' | '-' | '[' | ']' | '*' | ' ')
        })
}

/// The log length the page may ask for: its own number cut to `1..=LOG_MAX`, else the default.
#[must_use]
pub fn log_lines(asked: Option<u32>) -> u32 {
    asked.map_or(LOG_DEFAULT, |n| n.clamp(1, LOG_MAX))
}

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key)
        .and_then(Value::as_str)
        .map(str::to_owned)
        .filter(|s| !s.is_empty())
}

fn flag(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn parse_job(v: &Value) -> Option<Job> {
    let key = text(v, "key").filter(|k| valid_key(k))?;
    let state = text(v, "state")
        .filter(|s| STATES.contains(&s.as_str()))
        .unwrap_or_else(|| "unknown".to_owned());
    let offered: Vec<&str> = v
        .get("actions")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    let actions = ACTIONS
        .iter()
        .filter(|a| offered.contains(a))
        .map(|a| (*a).to_owned())
        .collect();
    Some(Job {
        key,
        platform: text(v, "platform").unwrap_or_default(),
        repo: text(v, "repo").unwrap_or_default(),
        owner: text(v, "owner").unwrap_or_default(),
        schedule: text(v, "schedule").unwrap_or_default(),
        cron: text(v, "cron"),
        next: text(v, "next"),
        purpose: text(v, "purpose").unwrap_or_default(),
        state,
        why: text(v, "why").unwrap_or_default(),
        needs_human: flag(v, "needs_human"),
        last_ok: text(v, "last_ok"),
        issue: text(v, "issue").filter(|u| {
            u.starts_with("https://github.com/databayt/")
                && !u.chars().any(|c| c.is_control() || c == ' ')
        }),
        label: text(v, "label"),
        logs: text(v, "logs"),
        paused: flag(v, "paused"),
        actions,
    })
}

/// Reads `list --json`: an array. Rows that are not jobs are left out; anything that is not an array is None.
#[must_use]
pub fn parse_list(out: &str) -> Option<Vec<Job>> {
    let whole = serde_json::from_str::<Value>(out.trim())
        .ok()
        .filter(Value::is_array);
    let value = whole.or_else(|| {
        out.lines()
            .rev()
            .map(str::trim)
            .find(|l| l.starts_with('['))
            .and_then(|l| serde_json::from_str::<Value>(l).ok())
    })?;
    Some(value.as_array()?.iter().filter_map(parse_job).collect())
}

/// Whether `verb` may be asked of the job with this key in this list: a valid key, listed, and offering the verb.
///
/// # Errors
/// [`JobsError::BadKey`], [`JobsError::NotFound`] or [`JobsError::NotAllowed`].
pub fn check_action<'a>(jobs: &'a [Job], key: &str, verb: &str) -> Result<&'a Job, JobsError> {
    if !valid_key(key) {
        return Err(JobsError::BadKey);
    }
    let job = jobs
        .iter()
        .find(|j| j.key == key)
        .ok_or(JobsError::NotFound)?;
    if ACTIONS.contains(&verb) && job.actions.iter().any(|a| a == verb) {
        Ok(job)
    } else {
        Err(JobsError::NotAllowed)
    }
}

/// The last non-empty line of a failed run, preferring the script's own `error` field.
fn failure(out: &RunOut) -> String {
    let from_json = |t: &str| {
        t.lines()
            .rev()
            .map(str::trim)
            .filter(|l| l.starts_with('{'))
            .find_map(|l| serde_json::from_str::<Value>(l).ok())
            .and_then(|v| text(&v, "error"))
    };
    let pick = |t: &str| {
        t.lines()
            .rev()
            .map(str::trim)
            .find(|l| !l.is_empty())
            .map(str::to_owned)
    };
    from_json(&out.stdout)
        .or_else(|| pick(&out.stderr))
        .or_else(|| pick(&out.stdout))
        .unwrap_or_else(|| "it failed without a message".to_owned())
        .chars()
        .take(200)
        .collect()
}

/// Cuts a log to its last [`LOG_BYTES`] bytes (on a character edge, from a line start when it can).
fn tail_text(s: &str) -> String {
    if s.len() <= LOG_BYTES {
        return s.to_owned();
    }
    let mut at = s.len() - LOG_BYTES;
    while !s.is_char_boundary(at) {
        at += 1;
    }
    let cut = &s[at..];
    cut.split_once('\n')
        .map_or(cut, |(_, rest)| rest)
        .to_owned()
}

// ---------------------------------------------------------------- the actions (runner injected)

/// The call for one verb, after the source check: no script is `NoEngine`, a script without the marker is `Older`.
fn call_for(kun: &Path, verb: &[String], timeout: Duration) -> Result<Call, JobsError> {
    let script = kun.join(SCRIPT);
    let source = std::fs::read_to_string(&script).map_err(|_| JobsError::NoEngine)?;
    if !source_is_new(&source) {
        return Err(JobsError::Older);
    }
    let mut args = vec![script.display().to_string()];
    args.extend(verb.iter().cloned());
    Ok(Call {
        program: Program::Node,
        args,
        timeout,
    })
}

fn words(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|p| (*p).to_owned()).collect()
}

/// The jobs. Never an error: a missing kun is unavailable with its line, an older one likewise, a failure with the script's.
pub async fn list_with<R: Runner>(runner: &R, kun: &Path) -> JobList {
    let call = match call_for(kun, &words(&["list", "--json"]), LIST_TIMEOUT) {
        Ok(c) => c,
        Err(e) => return JobList::unavailable(Some(e.to_string())),
    };
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => match parse_list(&out.stdout) {
            Some(jobs) => JobList {
                available: true,
                jobs,
                error: None,
            },
            None => JobList::unavailable(Some("the jobs could not be read".to_owned())),
        },
        Ok(out) => JobList::unavailable(Some(failure(&out))),
        Err(e) => JobList::unavailable(Some(e)),
    }
}

/// `run`, `pause` or `resume` for one job, only when a fresh list has it and it offers the verb.
///
/// # Errors
/// A missing or older kun, a key that is not valid or not listed, a verb the job does not offer, or the script's line.
pub async fn act_with<R: Runner>(
    runner: &R,
    kun: &Path,
    verb: &str,
    key: &str,
) -> Result<(), JobsError> {
    if !matches!(verb, "run" | "pause" | "resume") {
        return Err(JobsError::NotAllowed);
    }
    if !valid_key(key) {
        return Err(JobsError::BadKey);
    }
    let listed = list_with(runner, kun).await;
    if !listed.available {
        return Err(listed.error.map_or(JobsError::NoEngine, JobsError::Run));
    }
    check_action(&listed.jobs, key, verb)?;
    let call = call_for(
        kun,
        &[verb.to_owned(), key.to_owned(), "--json".to_owned()],
        ACT_TIMEOUT,
    )?;
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => Ok(()),
        Ok(out) => Err(JobsError::Run(failure(&out))),
        Err(e) => Err(JobsError::Run(e)),
    }
}

/// The log tail of one job, as plain text: only for a listed job that offers `log`.
///
/// # Errors
/// As [`act_with`].
pub async fn log_with<R: Runner>(
    runner: &R,
    kun: &Path,
    key: &str,
    lines: Option<u32>,
) -> Result<String, JobsError> {
    if !valid_key(key) {
        return Err(JobsError::BadKey);
    }
    let listed = list_with(runner, kun).await;
    if !listed.available {
        return Err(listed.error.map_or(JobsError::NoEngine, JobsError::Run));
    }
    check_action(&listed.jobs, key, "log")?;
    let verb = vec![
        "log".to_owned(),
        key.to_owned(),
        "--lines".to_owned(),
        log_lines(lines).to_string(),
    ];
    let call = call_for(kun, &verb, ACT_TIMEOUT)?;
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => Ok(tail_text(&out.stdout)),
        Ok(out) => Err(JobsError::Run(failure(&out))),
        Err(e) => Err(JobsError::Run(e)),
    }
}

// ---------------------------------------------------------------- commands

fn kun() -> Result<PathBuf, JobsError> {
    pack::kun_dir().map_err(|_| JobsError::NoEngine)
}

fn runner_in(kun: &Path) -> SystemRunner {
    SystemRunner {
        cwd: kun.to_path_buf(),
    }
}

/// `jobs_list` — every scheduled job. Never an error: no kun, an older kun or a failure is `available: false`.
#[tauri::command]
async fn jobs_list() -> JobList {
    match kun() {
        Ok(k) => list_with(&runner_in(&k), &k).await,
        Err(e) => JobList::unavailable(Some(e.to_string())),
    }
}

/// `jobs_run` — run the job now.
#[tauri::command]
async fn jobs_run(key: String) -> Result<(), JobsError> {
    let k = kun()?;
    act_with(&runner_in(&k), &k, "run", &key).await
}

/// `jobs_pause` — stop the job from firing until it is resumed.
#[tauri::command]
async fn jobs_pause(key: String) -> Result<(), JobsError> {
    let k = kun()?;
    act_with(&runner_in(&k), &k, "pause", &key).await
}

/// `jobs_resume` — let a paused job fire again.
#[tauri::command]
async fn jobs_resume(key: String) -> Result<(), JobsError> {
    let k = kun()?;
    act_with(&runner_in(&k), &k, "resume", &key).await
}

/// `jobs_log` — the last lines of the job's log (80 by default).
#[tauri::command]
async fn jobs_log(key: String, lines: Option<u32>) -> Result<String, JobsError> {
    let k = kun()?;
    log_with(&runner_in(&k), &k, &key, lines).await
}

/// `jobs_open_issue` — opens a job's databayt issue in the browser.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn jobs_open_issue(url: String) -> Result<(), JobsError> {
    if !url.starts_with("https://github.com/databayt/")
        || url.len() > 200
        || url.chars().any(|c| c.is_control() || c == ' ')
    {
        return Err(JobsError::Run(
            "only databayt GitHub links open from here".to_owned(),
        ));
    }
    crate::brain::providers::open_url(&url).map_err(JobsError::Run)
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("jobs")
        .invoke_handler(tauri::generate_handler![
            jobs_list,
            jobs_run,
            jobs_pause,
            jobs_resume,
            jobs_log,
            jobs_open_issue
        ])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
