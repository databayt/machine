use std::path::{Path, PathBuf};

use tauri::{Runtime, ipc::Invoke};

use serde_json::Value;

use super::{
    config::{LOG_TAIL, SCRIPT, START_TIMEOUT, VERB_TIMEOUT},
    queries::{call_for, last_line, parse_started, run_for, status_with},
    types::{LongError, LongList, LongStarted, Pay, TypedGoal},
    validation::{goal_args, goal_from_title, goal_from_words, is_private_run, start_args, task_is_private_run, title_of},
};
use crate::{
    network::valid_task_id,
    pack,
    server::{Runner, SystemRunner},
    tasks::{self, model::Task},
};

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
    file_with(runner, kun, &args).await
}

/// Files an issue for a goal typed in the chat and starts its run. Refuses when one with the same words is open, or when the status
/// cannot be read (a first try that timed out may have filed it).
///
/// # Errors
/// Private work on Free, an older kun, a bad repo name, an open run for the goal, or the script's last line.
pub async fn start_goal_with<R: Runner>(runner: &R, kun: &Path, ask: &TypedGoal) -> Result<LongStarted, LongError> {
    let script = kun.join(SCRIPT).display().to_string();
    if ask.private && ask.pay == Some(Pay::Free) {
        return Err(LongError::PrivateFree);
    }
    let args = goal_args(&script, ask).ok_or(LongError::BadRepo)?;
    let listed = status_with(runner, kun).await;
    if !listed.available {
        return Err(listed.error.map_or(LongError::Older, LongError::Run));
    }
    let title = title_of(&ask.goal);
    if listed.runs.iter().any(|r| r.title.trim() == title.trim()) {
        return Err(LongError::SameGoal);
    }
    file_with(runner, kun, &args).await
}

/// Runs kun's script with `args` (the script first) and reads the issue it filed.
async fn file_with<R: Runner>(runner: &R, kun: &Path, args: &[String]) -> Result<LongStarted, LongError> {
    let _busy = crate::health::brief(); // a silent update waits for the answer
    let call = call_for(kun, &args[1..], START_TIMEOUT)?;
    match runner.run(&call).await {
        Ok(out) if out.code == Some(0) => parse_started(&out.stdout).ok_or_else(|| LongError::Run("kun did not name the new issue".to_owned())),
        Ok(out) => Err(LongError::Run(last_line(&out))),
        Err(e) => Err(LongError::Run(e)),
    }
}

/// `stop <n>` or `resume <n>`, only for a run that `status` lists.
async fn change_with<R: Runner>(runner: &R, kun: &Path, verb: &str, n: u32) -> Result<(), LongError> {
    let _busy = crate::health::brief(); // a silent update waits for the answer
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

/// `long_start_goal` — files an issue for a goal typed in the chat, after the person's yes, and starts its run on this computer. The
/// private flag comes from the department's class here, never from the page; a class that cannot be read is private.
#[tauri::command]
async fn long_start_goal(goal: String, repo: String, department: String, pay: Option<Pay>) -> Result<LongStarted, LongError> {
    let goal = goal_from_words(&goal).ok_or(LongError::BadGoal)?;
    let k = kun()?;
    if !gh_present() {
        return Err(LongError::NoGh);
    }
    let root = crate::repos::repos_root().map_err(|_| LongError::BadRepo)?;
    let profile = crate::profile::current().map_err(|e| LongError::Run(e.to_string()))?.profile;
    let repo = crate::chat::validate_repo(Some(&repo), &root, &profile).ok().flatten().ok_or(LongError::BadRepo)?;
    let class = pack::meta_in(&k, &department).ok().map(|m| m.data);
    let ask = TypedGoal { goal, repo, private: is_private_run(false, None, class), pay };
    start_goal_with(&runner_in(&k), &k, &ask).await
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

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![long_status, long_start, long_start_goal, long_stop, long_resume, long_log]
}
