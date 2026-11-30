//! long — "Go long" on an issue: kun's long mode runs a goal step by step, unattended, and leaves every step on a
//! GitHub issue. This side only asks kun's `dispatch/long.mjs` to start, list, stop and resume, and reads its steps.
//!
//! Safety, in one place:
//! - No shell: argv only, `node` found on the GUI-safe search dirs, the goal is ONE argv element.
//! - An older kun's `long.mjs` has no `--json` and no `--parent`; given `status --json` it would take those words
//!   for a goal and file a real issue. So its source is read first and nothing runs unless it carries markers only
//!   the new one has.
//! - The page names a task id or a run number and nothing else. The goal is the task's own title, read here; the
//!   parent, the repo and the private flag are decided here. The app never says which agent runs it: that is kun's.
//! - Unknown or failed falls to the safe side: an unknown data class is private, an unknown kun is older, a status
//!   that cannot be read offers nothing.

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
    network::valid_task_id,
    pack::{self, DataClass},
    server::{Call, Program, RunOut, Runner, SystemRunner},
    tasks::{self, model::Task},
};

/// kun's script, relative to its checkout.
pub const SCRIPT: &str = ".claude/scripts/dispatch/long.mjs";
/// Listing asks GitHub for every repo of this machine: give it time, but not forever.
pub const STATUS_TIMEOUT: Duration = Duration::from_secs(30);
/// Filing the issue and starting the loop.
pub const START_TIMEOUT: Duration = Duration::from_secs(60);
/// Stop writes a file; resume re-labels and starts the loop detached.
pub const VERB_TIMEOUT: Duration = Duration::from_secs(30);
/// The goal is cut here; a title is one line, this is generous.
pub const GOAL_MAX: usize = 200;
/// How many journal lines the log asks for.
const LOG_TAIL: &str = "40";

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

/// A run that was just filed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "long/types.ts")]
pub struct LongStarted {
    pub url: String,
    pub number: u32,
}

// ---------------------------------------------------------------- pure

/// Whether this `long.mjs` is the new one: it names `--parent databayt/` and `status --json` in its usage text. An
/// older one has neither, and would file an issue for the word `status`.
#[must_use]
pub fn source_is_new(source: &str) -> bool {
    source.contains("--parent databayt/") && source.contains("status --json")
}

/// The goal for a run: the task's own title with control characters turned to spaces, leading dashes dropped (so
/// kun never reads the goal as an option), whitespace collapsed and the length capped. None when nothing is left.
#[must_use]
pub fn goal_from_title(title: &str) -> Option<String> {
    let spaced: String = title.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let words = spaced.split_whitespace().collect::<Vec<_>>().join(" ");
    let plain = words.trim_start_matches('-').trim();
    let cut: String = plain.chars().take(GOAL_MAX).collect();
    let goal = cut.trim().to_owned();
    if goal.is_empty() { None } else { Some(goal) }
}

/// Whether the run is private: the task says so, or its class (the formula's own when it has one, else the
/// department's) is private. A class that cannot be read is private.
#[must_use]
pub fn is_private_run(task_private: bool, formula: Option<DataClass>, pack_class: Option<DataClass>) -> bool {
    task_private || formula.or(pack_class).is_none_or(|class| class == DataClass::Private)
}

/// [`is_private_run`] read from kun's files for this task. An unreadable pack is private.
#[must_use]
pub fn task_is_private_run(kun: &Path, task: &Task) -> bool {
    let pack_class = pack::meta_in(kun, &task.department).ok().map(|m| m.data);
    let formula_id = task.formula.as_deref().or(task.kun.formula.as_deref());
    let formula = formula_id.and_then(|id| pack::formula_data(kun, &task.department, id));
    is_private_run(task.is_private, formula, pack_class)
}

/// The arguments after `node` that start a run: the script, then every option, then the goal last as one element.
/// Options come first so no goal can be taken for a verb (`stop`, `status`) and a goal never follows a flag that
/// wants a value. `id` must already be a valid task id; it names the parent and the repo.
#[must_use]
pub fn start_args(script: &str, id: &str, goal: &str, private: bool) -> Option<Vec<String>> {
    if !valid_task_id(id) {
        return None;
    }
    let repo = id.strip_prefix("databayt/")?.split_once('#')?.0;
    let mut args = vec![
        script.to_owned(),
        "--parent".to_owned(),
        id.to_owned(),
        "--in".to_owned(),
        format!("databayt/{repo}"),
        "--repo".to_owned(),
        repo.to_owned(),
    ];
    if private {
        args.push("--private".to_owned());
    }
    args.push(goal.to_owned());
    Some(args)
}

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).map(str::to_owned)
}

fn flag(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn whole(v: &Value) -> Option<u32> {
    v.as_u64().and_then(|n| u32::try_from(n).ok())
}

fn parse_run(v: &Value) -> Option<LongRun> {
    let n = v.get("n").and_then(whole).filter(|n| *n > 0)?;
    let steps: Vec<LongStep> = v
        .get("steps")
        .and_then(Value::as_array)
        .map(|rows| {
            rows.iter()
                .filter_map(|s| Some(LongStep { text: text(s, "text")?, done: flag(s, "done") }))
                .collect()
        })
        .unwrap_or_default();
    let counted = |key: &str, fallback: usize| v.get(key).and_then(whole).unwrap_or_else(|| u32::try_from(fallback).unwrap_or(0));
    let finished = steps.iter().filter(|s| s.done).count();
    Some(LongRun {
        n,
        repo: text(v, "repo")?,
        title: text(v, "title").unwrap_or_default(),
        url: text(v, "url").unwrap_or_default(),
        running: flag(v, "running"),
        paused: flag(v, "paused"),
        last: text(v, "last"),
        // Only a well-formed parent counts: it is what a run is matched to a task by.
        parent: text(v, "parent").filter(|p| valid_task_id(p)),
        is_private: flag(v, "private"),
        done: counted("done", finished),
        total: counted("total", steps.len()),
        steps,
    })
}

/// Reads `status --json`: one line, an array. Rows that are not runs are left out; anything else is None.
#[must_use]
pub fn parse_status(out: &str) -> Option<Vec<LongRun>> {
    let line = out.lines().rev().map(str::trim).find(|l| l.starts_with('['))?;
    let rows = serde_json::from_str::<Value>(line).ok()?;
    Some(rows.as_array()?.iter().filter_map(parse_run).collect())
}

/// The new issue's address and number: the first output line that is a GitHub issue address.
#[must_use]
pub fn parse_started(out: &str) -> Option<LongStarted> {
    out.lines().map(str::trim).find_map(|line| {
        let rest = line.strip_prefix("https://github.com/")?;
        if rest.contains(char::is_whitespace) || !rest.contains("/issues/") {
            return None;
        }
        let number = rest.rsplit('/').next()?.parse::<u32>().ok().filter(|n| *n > 0)?;
        Some(LongStarted { url: line.to_owned(), number })
    })
}

/// The run for this parent, when there is one.
#[must_use]
pub fn run_for<'a>(runs: &'a [LongRun], parent: &str) -> Option<&'a LongRun> {
    runs.iter().find(|r| r.parent.as_deref() == Some(parent))
}

/// The last non-empty line of a failed run, cut to something a person can read.
fn last_line(out: &RunOut) -> String {
    let pick = |t: &str| t.lines().rev().map(str::trim).find(|l| !l.is_empty()).map(str::to_owned);
    pick(&out.stderr)
        .or_else(|| pick(&out.stdout))
        .unwrap_or_else(|| "it failed without a message".to_owned())
        .chars()
        .take(200)
        .collect()
}

// ---------------------------------------------------------------- the actions (runner injected)

/// The call for one verb, after the source check. An older kun, or none, is refused before anything runs.
fn call_for(kun: &Path, verb: &[String], timeout: Duration) -> Result<Call, LongError> {
    let script = kun.join(SCRIPT);
    let source = std::fs::read_to_string(&script).map_err(|_| LongError::Older)?;
    if !source_is_new(&source) {
        return Err(LongError::Older);
    }
    let mut args = vec![script.display().to_string()];
    args.extend(verb.iter().cloned());
    Ok(Call { program: Program::Node, args, timeout })
}

fn words(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|p| (*p).to_owned()).collect()
}

/// The open runs. Never an error: an older kun is unavailable with no line, a failure with one.
pub async fn status_with<R: Runner>(runner: &R, kun: &Path) -> LongList {
    let call = match call_for(kun, &words(&["status", "--json"]), STATUS_TIMEOUT) {
        Ok(c) => c,
        Err(LongError::Older) => return LongList::unavailable(None),
        Err(e) => return LongList::unavailable(Some(e.to_string())),
    };
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => match parse_status(&out.stdout) {
            Some(runs) => LongList { available: true, runs, error: None },
            None => LongList::unavailable(Some("the long runs could not be read".to_owned())),
        },
        Ok(out) => LongList::unavailable(Some(last_line(&out))),
        Err(e) => LongList::unavailable(Some(e)),
    }
}

/// Files a child issue for `task` and starts its run. Refuses when a run for it already exists, or when the
/// status cannot be read (so a double start can never happen on a guess).
///
/// # Errors
/// An older kun, a task with no goal, an existing run, or the script's last line.
pub async fn start_with<R: Runner>(runner: &R, kun: &Path, task: &Task) -> Result<LongStarted, LongError> {
    if !valid_task_id(&task.id) {
        return Err(LongError::BadTask);
    }
    let goal = goal_from_title(&task.title).ok_or(LongError::NoGoal)?;
    let listed = status_with(runner, kun).await;
    if !listed.available {
        return Err(listed.error.map_or(LongError::Older, LongError::Run));
    }
    if run_for(&listed.runs, &task.id).is_some() {
        return Err(LongError::Exists);
    }
    let private = task_is_private_run(kun, task);
    let script = kun.join(SCRIPT).display().to_string();
    let args = start_args(&script, &task.id, &goal, private).ok_or(LongError::BadTask)?;
    let call = call_for(kun, &args[1..], START_TIMEOUT)?;
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => parse_started(&out.stdout).ok_or_else(|| LongError::Run("kun did not name the new issue".to_owned())),
        Ok(out) => Err(LongError::Run(last_line(&out))),
        Err(e) => Err(LongError::Run(e)),
    }
}

/// `stop <n>` or `resume <n>`, only for a run that `status` lists.
async fn change_with<R: Runner>(runner: &R, kun: &Path, verb: &str, n: u32) -> Result<(), LongError> {
    let listed = status_with(runner, kun).await;
    if !listed.available {
        return Err(listed.error.map_or(LongError::Older, LongError::Run));
    }
    if !listed.runs.iter().any(|r| r.n == n) {
        return Err(LongError::NotFound);
    }
    let call = call_for(kun, &[verb.to_owned(), n.to_string()], VERB_TIMEOUT)?;
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => Ok(()),
        Ok(out) => Err(LongError::Run(last_line(&out))),
        Err(e) => Err(LongError::Run(e)),
    }
}

/// Asks the loop to pause after its current step.
///
/// # Errors
/// An older kun, a number that is not a listed run, or the script's last line.
pub async fn stop_with<R: Runner>(runner: &R, kun: &Path, n: u32) -> Result<(), LongError> {
    change_with(runner, kun, "stop", n).await
}

/// Starts a paused run again.
///
/// # Errors
/// An older kun, a number that is not a listed run, or the script's last line.
pub async fn resume_with<R: Runner>(runner: &R, kun: &Path, n: u32) -> Result<(), LongError> {
    change_with(runner, kun, "resume", n).await
}

/// The last journal entries of one run: an array, empty on any failure.
pub async fn log_with<R: Runner>(runner: &R, kun: &Path, n: u32) -> Value {
    let verb = vec!["log".to_owned(), n.to_string(), "--json".to_owned(), "--tail".to_owned(), LOG_TAIL.to_owned()];
    let Ok(call) = call_for(kun, &verb, VERB_TIMEOUT) else {
        return Value::Array(Vec::new());
    };
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => out
            .stdout
            .lines()
            .rev()
            .map(str::trim)
            .find(|l| l.starts_with('['))
            .and_then(|l| serde_json::from_str::<Value>(l).ok())
            .filter(Value::is_array)
            .unwrap_or_else(|| Value::Array(Vec::new())),
        _ => Value::Array(Vec::new()),
    }
}

// ---------------------------------------------------------------- commands

fn kun() -> Result<PathBuf, LongError> {
    pack::kun_dir().map_err(|e| LongError::NoKun(e.to_string()))
}

/// The GitHub command line is what kun files and lists with; without it nothing here is offered.
fn gh_present() -> bool {
    crate::driver::find_binary("gh", &crate::driver::search_dirs()).is_some()
}

fn runner_in(kun: &Path) -> SystemRunner {
    SystemRunner { cwd: kun.to_path_buf() }
}

/// `long_status` — the open long runs. Never an error: no kun, no `gh`, an older kun or a failure is
/// `available: false` (with a line when there is one to say).
#[tauri::command]
async fn long_status() -> LongList {
    let Ok(k) = kun() else { return LongList::unavailable(None) };
    if !gh_present() {
        return LongList::unavailable(None);
    }
    status_with(&runner_in(&k), &k).await
}

/// `long_start` — files a child issue for the task and starts its run on this computer. The page sends the task
/// id only; the goal is the task's own title.
#[tauri::command]
async fn long_start(task_id: String) -> Result<LongStarted, LongError> {
    if !valid_task_id(&task_id) {
        return Err(LongError::BadTask);
    }
    let k = kun()?;
    if !gh_present() {
        return Err(LongError::NoGh);
    }
    let task = tasks::task_by_id(&task_id).await.map_err(|e| LongError::Task(e.to_string()))?;
    // The id the page named is the one asked for; a task that came back under another id is refused.
    if task.id != task_id {
        return Err(LongError::BadTask);
    }
    start_with(&runner_in(&k), &k, &task).await
}

/// `long_stop` — pause after the current step.
#[tauri::command]
async fn long_stop(n: u32) -> Result<(), LongError> {
    let k = kun()?;
    if !gh_present() {
        return Err(LongError::NoGh);
    }
    stop_with(&runner_in(&k), &k, n).await
}

/// `long_resume` — start a paused run again.
#[tauri::command]
async fn long_resume(n: u32) -> Result<(), LongError> {
    let k = kun()?;
    if !gh_present() {
        return Err(LongError::NoGh);
    }
    resume_with(&runner_in(&k), &k, n).await
}

/// `long_log` — the last journal entries of a run, an array (empty when there is none).
#[tauri::command]
async fn long_log(n: u32) -> Value {
    match kun() {
        Ok(k) => log_with(&runner_in(&k), &k, n).await,
        Err(_) => Value::Array(Vec::new()),
    }
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("long")
        .invoke_handler(tauri::generate_handler![long_status, long_start, long_stop, long_resume, long_log])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
