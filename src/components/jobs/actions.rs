use std::path::{Path, PathBuf};

use tauri::{AppHandle, Runtime, ipc::Invoke};

use super::{
    config::{ACT_TIMEOUT, WATCH_EVERY, WATCH_LEASE},
    queries::{call_for, failure, list_with, tail_text},
    types::{JobList, JobsError},
    validation::{check_action, log_lines, mode_words, valid_key, valid_time},
};
use crate::{
    pack,
    ttl::live::live,
    server::{Runner, SystemRunner},
};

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

/// Moves a listed launchd job to a new daily time: `jobs.mjs reschedule <key> <time> --apply`.
///
/// # Errors
/// A time that is not `HH:MM`, a key that is not valid or not listed, a job that is not a launchd job, or the script's line.
pub async fn reschedule_with<R: Runner>(
    runner: &R,
    kun: &Path,
    key: &str,
    time: &str,
) -> Result<(), JobsError> {
    if !valid_key(key) {
        return Err(JobsError::BadKey);
    }
    if !valid_time(time) {
        return Err(JobsError::BadTime);
    }
    let listed = list_with(runner, kun).await;
    if !listed.available {
        return Err(listed.error.map_or(JobsError::NoEngine, JobsError::Run));
    }
    let job = listed.jobs.iter().find(|j| j.key == key).ok_or(JobsError::NotFound)?;
    if job.platform != "launchd" {
        return Err(JobsError::NotAllowed);
    }
    let call = call_for(
        kun,
        &["reschedule".to_owned(), key.to_owned(), time.to_owned(), "--apply".to_owned()],
        ACT_TIMEOUT,
    )?;
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => Ok(()),
        Ok(out) => Err(JobsError::Run(failure(&out))),
        Err(e) => Err(JobsError::Run(e)),
    }
}

/// Sets how a listed job is scheduled: `jobs.mjs mode <key> auto|time HH:MM|every N --apply`.
///
/// # Errors
/// A bad key, mode or value (nothing runs), a key not listed, a job that is neither launchd nor offers modes, or the script's line.
pub async fn set_mode_with<R: Runner>(
    runner: &R,
    kun: &Path,
    key: &str,
    mode: &str,
    value: Option<&str>,
) -> Result<(), JobsError> {
    if !valid_key(key) {
        return Err(JobsError::BadKey);
    }
    let words = mode_words(mode, value)?;
    let listed = list_with(runner, kun).await;
    if !listed.available {
        return Err(listed.error.map_or(JobsError::NoEngine, JobsError::Run));
    }
    let job = listed.jobs.iter().find(|j| j.key == key).ok_or(JobsError::NotFound)?;
    if job.platform != "launchd" && job.modes.as_ref().is_none_or(Vec::is_empty) {
        return Err(JobsError::NotAllowed);
    }
    let mut argv = vec!["mode".to_owned(), key.to_owned()];
    argv.extend(words);
    argv.push("--apply".to_owned());
    let call = call_for(kun, &argv, ACT_TIMEOUT)?;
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

/// `jobs_watch` — `on` grants or renews a lease on the list: while it lives, the list is recomputed every minute and
/// `jobs://live` carries it whenever it changed (and once when a watch starts). Off stops at once.
#[tauri::command]
async fn jobs_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    if on {
        live().watch_app(&app, "jobs", WATCH_EVERY, WATCH_LEASE, || async { serde_json::to_value(jobs_list().await).ok() });
    } else {
        live().stop("jobs");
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

/// `jobs_reschedule` — move a launchd job to a new daily time (`HH:MM`).
#[tauri::command]
async fn jobs_reschedule(key: String, time: String) -> Result<(), JobsError> {
    let k = kun()?;
    reschedule_with(&runner_in(&k), &k, &key, &time).await
}

/// `jobs_set_mode` — how a job is scheduled: `auto`, `time` (`value` = `HH:MM`) or `interval` (`value` = hours, 1 to 24).
#[tauri::command]
async fn jobs_set_mode(key: String, mode: String, value: Option<String>) -> Result<(), JobsError> {
    let k = kun()?;
    set_mode_with(&runner_in(&k), &k, &key, &mode, value.as_deref()).await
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
    crate::model::providers::open_url(&url).map_err(JobsError::Run)
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![jobs_list, jobs_watch, jobs_run, jobs_pause, jobs_resume, jobs_reschedule, jobs_set_mode, jobs_log, jobs_open_issue]
}
