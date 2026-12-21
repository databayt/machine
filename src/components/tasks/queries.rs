use std::{fs, path::PathBuf};

use super::{
    cache::facts_now,
    commits,
    config::{MAX_RECEIPT_MS, SEED_FILE},
    model::{Task, TaskDetail, TasksResponse, TasksView},
    readiness::{self, Facts},
    types::TaskError,
};
use crate::{
    network::{api::{self, Api, HttpApi}, host::{Host, RealHost}, valid_task_id},
    pack,
    profile,
    settings,
};

/// What the machine looks like right now, from local git state only (no network). Blocking (git,
/// filesystem): call off the async thread.
#[must_use]
pub fn gather_facts(host: &impl Host) -> Facts {
    gather_facts_with(host, false)
}

/// [`gather_facts`], optionally fetching every clone first so `behind` is the remote's truth now.
#[must_use]
pub fn gather_facts_with(host: &impl Host, fetch: bool) -> Facts {
    // The probes do not depend on each other and a fetch (one per clone) dominates: run
    // them side by side so the call costs the slowest probe, not the sum.
    std::thread::scope(|s| {
        let repos = s.spawn(|| if fetch { host.fetch_repos() } else { host.repos() });
        let items = s.spawn(|| host.item_states().unwrap_or_default());
        let allowed_items = s.spawn(|| host.allowed_items());
        let gate = s.spawn(|| host.gate());
        let me = host.login();
        let allowed_repos = host.allowed_repos();
        Facts {
            me,
            repos: repos.join().unwrap_or_default(),
            items: items.join().unwrap_or_default(),
            allowed_items: allowed_items.join().unwrap_or_default(),
            allowed_repos,
            gate: gate.join().unwrap_or_default(),
        }
    })
}

/// The folder a run starts in: the profile's workspace, else the department's pack folder.
pub(super) fn work_dir() -> Result<PathBuf, TaskError> {
    let local = |e: String| TaskError::Local(e);
    let s = settings::load().map_err(|e| local(e.to_string()))?;
    let resolved = profile::current().map_err(|e| local(e.to_string()))?;
    if resolved.explicit {
        Ok(pack::workspace(&resolved.profile)
            .map_err(|e| local(e.to_string()))?
            .dir)
    } else {
        pack::workdir(&profile::effective_department(&resolved.profile, &s.department)).map_err(|e| local(e.to_string()))
    }
}

pub(super) fn departments_to_search() -> Vec<String> {
    let mut out = Vec::new();
    // kun's queue refuses a department it does not know, and one refusal ends the search: a repo's own is never asked for.
    if let Ok(s) = settings::load_effective()
        && pack::guest::repo_of_department(&s.department).is_none()
    {
        out.push(s.department);
    }
    if let Ok(r) = profile::current() {
        for d in r.profile.departments {
            if !out.contains(&d.name) {
                out.push(d.name);
            }
        }
    }
    out
}

/// The tasks of a department with a verdict for each.
///
/// # Errors
/// When the API call fails.
pub async fn view_with(
    api: &impl Api,
    facts: &Facts,
    department: &str,
) -> Result<TasksView, TaskError> {
    let tasks: TasksResponse =
        api::get_json(api, &format!("/api/machine/tasks?department={department}")).await?;
    Ok(readiness::view(tasks, facts))
}

/// Finds a task by id across departments.
pub(super) async fn find_task(
    api: &impl Api,
    facts: &Facts,
    departments: &[String],
    id: &str,
) -> Result<(Task, TasksView), TaskError> {
    for department in departments {
        let view = view_with(api, facts, department).await?;
        let hit = view
            .tasks
            .mine
            .iter()
            .chain(&view.tasks.board)
            .find(|t| t.id == id)
            .cloned();
        if let Some(task) = hit {
            return Ok((task, view));
        }
    }
    Err(TaskError::NotFound)
}

/// One task by id, read the way the queue is (the same API, the departments this machine searches). Used by
/// the long runs, which take the task's own title as the goal instead of a title sent from the page.
///
/// # Errors
/// A bad id, an API failure, or [`TaskError::NotFound`].
pub async fn task_by_id(id: &str) -> Result<Task, TaskError> {
    if !valid_task_id(id) {
        return Err(TaskError::Invalid("task id is invalid"));
    }
    let facts = facts_now(false).await?;
    let (task, _) = find_task(&HttpApi::from_process()?, &facts, &departments_to_search(), id).await?;
    Ok(task)
}

/// The formula and the stage an issue was filled from, best effort: `Task.formula` or the kun block's
/// `formula=`, and the block's `stage=`. A failed lookup only means a thinner receipt.
pub async fn task_labels(api: &impl Api, id: &str) -> (Option<String>, Option<String>) {
    match api::get_json::<TaskDetail>(api, &format!("/api/machine/task?id={}", id.replace('#', "%23"))).await {
        Ok(d) => (d.task.formula.or(d.task.kun.formula), d.task.kun.stage),
        Err(_) => (None, None),
    }
}

/// The commits a run left, best effort: the clones of the task's own repo and of the repos its kun block lists,
/// searched since the task started here. Blocking (git): call off the async thread.
pub(super) fn task_commits(id: &str, repos: &[String], duration_ms: u64) -> Vec<String> {
    let Some((own, number)) = id.strip_prefix("databayt/").and_then(|r| r.split_once('#')) else {
        return Vec::new();
    };
    let Ok(number) = number.parse::<u32>() else { return Vec::new() };
    let mut names: Vec<String> = repos.to_vec();
    if !names.iter().any(|n| n == own) {
        names.push(own.to_owned());
    }
    let dirs: Vec<(PathBuf, bool)> = task_repo_dirs(&RealHost, &names)
        .into_iter()
        .map(|p| {
            let is_own = p.file_name().is_some_and(|n| n.to_string_lossy() == own);
            (p, is_own)
        })
        .collect();
    commits::collect(&dirs, own, number, duration_ms / 1000 + 120)
}

/// The kun block's repos of a task, best effort (a failed lookup only means fewer commits found).
pub(super) async fn task_repos(api: &impl Api, id: &str) -> Vec<String> {
    match api::get_json::<TaskDetail>(api, &format!("/api/machine/task?id={}", id.replace('#', "%23"))).await {
        Ok(d) => d.task.kun.repos,
        Err(_) => Vec::new(),
    }
}

pub(super) fn run_facts() -> (String, u64) {
    let driver = match (profile::current(), settings::load()) {
        (Ok(r), _) if r.driver_locked => r.profile.driver,
        (_, Ok(s)) => s.driver,
        (Ok(r), Err(_)) => r.profile.driver,
        _ => crate::driver::DriverKind::Claude,
    };
    let started = work_dir()
        .ok()
        .and_then(|d| fs::metadata(d.join(SEED_FILE)).ok())
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.elapsed().ok())
        .and_then(|d| u64::try_from(d.as_millis()).ok())
        .unwrap_or(0)
        // The server refuses a receipt longer than a week; an order may be held longer.
        .min(MAX_RECEIPT_MS);
    (driver.binary().to_owned(), started)
}

/// The repo folders a task's run opens, among the clones on this machine: used by chat.
#[must_use]
pub fn task_repo_dirs(host: &impl Host, names: &[String]) -> Vec<PathBuf> {
    host.repo_paths()
        .into_iter()
        .filter(|p| {
            p.file_name()
                .is_some_and(|n| names.iter().any(|r| r.as_str() == n.to_string_lossy()))
        })
        .collect()
}
