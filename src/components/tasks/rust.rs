//! tasks — the task gate. A task is a GitHub issue; kun's API lists and claims them, this side
//! decides whether *this machine* may start one (`readiness.rs`) and gives the chat everything
//! the work needs: `TASK.md` in the working folder, and the required repos opened with the run.
//!
//! `start` re-checks the gate, claims on the server (atomic there), writes the seed and remembers
//! the held task for the heartbeat. Nothing is skipped silently: only the CEO closes an issue.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::Arc,
};

use serde::Serialize;
use tauri::{
    AppHandle, Emitter, Runtime,
    ipc::Channel,
    plugin::{Builder, TauriPlugin},
};

use crate::{
    network::{
        api::{self, Api, ApiError, HttpApi},
        host::{self, Host, RealHost},
        model::Receipt,
        valid_task_id,
    },
    pack, profile, settings,
};

#[path = "commits.rs"]
pub mod commits;
#[path = "ghissues.rs"]
pub mod ghissues;
#[path = "model.rs"]
pub mod model;
#[path = "outbox.rs"]
pub mod outbox;
#[path = "readiness.rs"]
pub mod readiness;
#[path = "upload.rs"]
pub mod upload;

use model::{Context, ReadyState, Task, TaskDetail, TasksResponse, TasksView};
use readiness::Facts;
use crate::ttl::swr::{Mode, Source};

/// The seed's file name, in the working folder.
pub const SEED_FILE: &str = "TASK.md";

/// Written beside the seed of a task whose issue carries `data:private`, holding its id. The seed's own
/// header only names the repos, so this is what a later run reads to know the task is private.
pub const PRIVATE_FILE: &str = "TASK.private";

/// Whether the task started in `dir` is private: its marker names this very id. A task started
/// before the marker existed has none, so it reads as not private here (the department's and the
/// formula's class still apply).
#[must_use]
pub fn task_is_private(dir: &Path, id: &str) -> bool {
    fs::read_to_string(dir.join(PRIVATE_FILE)).is_ok_and(|t| t.trim() == id)
}

/// Keeps the marker in step with the task just started: written when it is private, removed when not,
/// so a marker left by an earlier task can never apply to this one.
fn mark_private(dir: &Path, task: &Task) -> std::io::Result<()> {
    if task.is_private {
        fs::write(dir.join(PRIVATE_FILE), &task.id)
    } else {
        match fs::remove_file(dir.join(PRIVATE_FILE)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum TaskError {
    #[error(transparent)]
    Api(#[from] ApiError),
    #[error("{0}")]
    Invalid(&'static str),
    #[error("task not found")]
    NotFound,
    #[error("not ready: {}", .0.join(", "))]
    NotReady(Vec<String>),
    #[error("kun refused: {0}")]
    Refused(String),
    #[error("{0}")]
    Local(String),
}

impl Serialize for TaskError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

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
fn work_dir() -> Result<PathBuf, TaskError> {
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

fn departments_to_search() -> Vec<String> {
    let mut out = Vec::new();
    if let Ok(s) = settings::load_effective() {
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

/// A refusal arrives as `{ error, detail? }`: always on a 409, and on any other 4xx that carries one.
/// The reason is the server's, word then detail, so the person reads what kun said.
fn refusal(err: ApiError) -> TaskError {
    if let ApiError::Status { status, body } = &err
        && (400..500).contains(status)
    {
        let parsed: Option<serde_json::Value> = serde_json::from_str(body).ok();
        let word = parsed
            .as_ref()
            .and_then(|v| v.get("error"))
            .and_then(|e| e.as_str());
        let detail = parsed
            .as_ref()
            .and_then(|v| v.get("detail"))
            .and_then(|e| e.as_str());
        match (word, detail) {
            (Some(w), Some(d)) => return TaskError::Refused(format!("{w}: {d}")),
            (Some(w), None) => return TaskError::Refused(w.to_owned()),
            _ if *status == 409 => return TaskError::Refused(body.clone()),
            _ => {}
        }
    }
    TaskError::Api(err)
}

/// Finds a task by id across departments.
async fn find_task(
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

/// The machine-wide state file a run's seed quotes from: `KUN_AWARE`, else `~/.claude/state/aware.md`.
fn aware_path() -> Option<PathBuf> {
    match std::env::var_os("KUN_AWARE") {
        Some(p) if !p.is_empty() => Some(PathBuf::from(p)),
        _ => dirs::home_dir().map(|h| h.join(".claude/state/aware.md")),
    }
}

/// [`start_with_aware`] without the state excerpt.
///
/// # Errors
/// As [`start_with_aware`].
pub async fn start_with(
    api: &impl Api,
    facts: &Facts,
    departments: &[String],
    dir: &Path,
    id: &str,
) -> Result<Task, TaskError> {
    start_with_aware(api, facts, departments, dir, id, None).await
}

/// The context pack, best effort: the last comments from kun and the `aware` lines about the repos.
/// A failure only means a thinner `TASK.md`.
async fn gather_context(api: &impl Api, task: &Task, aware: Option<&Path>) -> Context {
    let comments = api::get_json::<TaskDetail>(api, &format!("/api/machine/task?id={}", task.id.replace('#', "%23")))
        .await
        .map(|d| d.comments)
        .unwrap_or_default();
    let aware = aware
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|t| readiness::aware_excerpt(&t, &task.kun.repos));
    Context { comments, aware }
}

/// Re-checks the gate, claims on the server, writes the seed (with the context pack) into `dir`.
/// Returns the task.
///
/// # Errors
/// [`TaskError::NotReady`] when the gate says no, [`TaskError::Refused`] when the server does.
pub async fn start_with_aware(
    api: &impl Api,
    facts: &Facts,
    departments: &[String],
    dir: &Path,
    id: &str,
    aware: Option<&Path>,
) -> Result<Task, TaskError> {
    if !valid_task_id(id) {
        return Err(TaskError::Invalid("task id is invalid"));
    }
    let (task, view) = find_task(api, facts, departments, id).await?;
    let verdict = &view.readiness[&task.id];
    if verdict.state != ReadyState::Ready {
        return Err(TaskError::NotReady(verdict.missing.clone()));
    }
    let already_mine = !facts.me.is_empty() && task.holder.as_deref() == Some(facts.me.as_str());
    let task = if already_mine {
        task
    } else {
        let answer: serde_json::Value =
            api::post_json(api, "/api/machine/claim", &serde_json::json!({ "id": id }))
                .await
                .map_err(refusal)?;
        if answer.get("ok").and_then(serde_json::Value::as_bool) == Some(false) {
            let why = answer
                .get("error")
                .and_then(|e| e.as_str())
                .unwrap_or("refused");
            return Err(TaskError::Refused(why.to_owned()));
        }
        answer
            .get("task")
            .and_then(|t| serde_json::from_value(t.clone()).ok())
            .unwrap_or(task)
    };
    let ctx = gather_context(api, &task, aware).await;
    fs::write(dir.join(SEED_FILE), readiness::seed_text_with(&task, &ctx))
        .map_err(|e| TaskError::Local(e.to_string()))?;
    mark_private(dir, &task).map_err(|e| TaskError::Local(e.to_string()))?;
    Ok(task)
}

/// POSTs to `release` or `done` and treats `{ ok: false }` as a refusal.
async fn post_simple(api: &impl Api, path: &str, body: serde_json::Value) -> Result<(), TaskError> {
    let answer: serde_json::Value = api::post_json(api, path, &body).await.map_err(refusal)?;
    if answer.get("ok").and_then(serde_json::Value::as_bool) == Some(false) {
        let why = answer
            .get("error")
            .and_then(|e| e.as_str())
            .unwrap_or("refused");
        return Err(TaskError::Refused(why.to_owned()));
    }
    Ok(())
}

/// Gives the task back.
///
/// # Errors
/// On a bad id or a refused call.
pub async fn release_with(api: &impl Api, id: &str) -> Result<(), TaskError> {
    if !valid_task_id(id) {
        return Err(TaskError::Invalid("task id is invalid"));
    }
    post_simple(api, "/api/machine/release", serde_json::json!({ "id": id })).await
}

/// Hands the task to review with a summary.
///
/// # Errors
/// On a bad id, an empty or oversized summary, or a refused call.
pub async fn finish_with(api: &impl Api, id: &str, summary: &str) -> Result<(), TaskError> {
    if !valid_task_id(id) {
        return Err(TaskError::Invalid("task id is invalid"));
    }
    let summary = summary.trim();
    if summary.is_empty() || summary.chars().count() > 4000 {
        return Err(TaskError::Invalid("summary must be 1 to 4000 characters"));
    }
    post_simple(
        api,
        "/api/machine/done",
        serde_json::json!({ "id": id, "summary": summary }),
    )
    .await
}

/// Posts the run receipt: kun comments it on the issue and moves the task to review. Only the
/// holder may; the token stays inside the HTTP edge.
///
/// # Errors
/// [`TaskError::Invalid`] when the receipt breaks the schema (nothing is sent),
/// [`TaskError::Refused`] on a 409.
pub async fn receipt_with(api: &impl Api, receipt: &Receipt) -> Result<(), TaskError> {
    receipt.validate().map_err(TaskError::Invalid)?;
    let answer = api::post_receipt(api, receipt).await.map_err(refusal)?;
    if answer.get("ok").and_then(serde_json::Value::as_bool) == Some(false) {
        let why = answer
            .get("error")
            .and_then(|e| e.as_str())
            .unwrap_or("refused");
        return Err(TaskError::Refused(why.to_owned()));
    }
    Ok(())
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
fn task_commits(id: &str, repos: &[String], duration_ms: u64) -> Vec<String> {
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
async fn task_repos(api: &impl Api, id: &str) -> Vec<String> {
    match api::get_json::<TaskDetail>(api, &format!("/api/machine/task?id={}", id.replace('#', "%23"))).await {
        Ok(d) => d.task.kun.repos,
        Err(_) => Vec::new(),
    }
}

/// The driver this machine runs (the profile's when it fixes one) and the milliseconds since the
/// task was started here (the seed's age); both best effort.
/// The longest duration the kun API accepts on a run receipt (`receiptSchema.durationMs`).
const MAX_RECEIPT_MS: u64 = 7 * 24 * 3600 * 1000;

fn run_facts() -> (String, u64) {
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

/// Forgets the held task and its seed, when they are `id`'s.
fn clear_held(id: &str) {
    if host::held_task().as_deref() == Some(id) {
        if let Err(e) = host::set_held_task(None) {
            tracing::warn!("could not clear the held task: {e}");
        }
        if let Ok(dir) = work_dir() {
            let seed = dir.join(SEED_FILE);
            if fs::read_to_string(&seed).is_ok_and(|t| readiness::seed_repos(&t, id).is_some()) {
                let _ = fs::remove_file(seed);
            }
        }
    }
}

/// The machine's facts, 60 s TTL. Concurrent callers share one gathering. `start`, `release`, `done`,
/// `post_receipt` and `submit_work` drop it ([`forget_facts`]); `start` also bypasses it to re-check.
static FACTS: crate::ttl::Ttl<(), Facts> = crate::ttl::Ttl::new(std::time::Duration::from_mins(1));

/// The last `tasks` answer per department (one slot): 10 s in memory, and on disk so a launch shows
/// the last run's board at once while a fresh one is built behind it (`tasks://fresh`).
static VIEW: crate::ttl::swr::Swr<String, TasksView> =
    crate::ttl::swr::Swr::new("tasks", std::time::Duration::from_secs(10));

/// When the clones were last fetched. The background pass fetches at most once in [`FETCH_EVERY`].
static LAST_FETCH: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);

const FETCH_EVERY: std::time::Duration = std::time::Duration::from_mins(2);

/// How long after a cold, snapshot-less answer the first background fetch runs.
const FIRST_FETCH: std::time::Duration = std::time::Duration::from_secs(5);

fn mark_fetched() {
    *LAST_FETCH.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = Some(std::time::Instant::now());
}

/// True (and the clock restarts) when the clones have not been fetched for [`FETCH_EVERY`].
fn fetch_due() -> bool {
    let mut last = LAST_FETCH.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let due = last.is_none_or(|at| at.elapsed() >= FETCH_EVERY);
    if due {
        *last = Some(std::time::Instant::now());
    }
    due
}

fn forget_facts() {
    FACTS.invalidate();
    VIEW.invalidate();
}

/// The facts for a request: local git state only, so it never waits on the network. `refresh` (the
/// gate's re-check in `start`) is the one caller that fetches, since `behind:<repo>` must be the
/// remote's truth at that moment.
async fn facts_now(refresh: bool) -> Result<Facts, TaskError> {
    tokio::task::spawn_blocking(move || {
        FACTS.get_or_compute(&(), refresh, || {
            if refresh {
                mark_fetched();
            }
            gather_facts_with(&RealHost, refresh)
        })
    })
    .await
    .map_err(|e| TaskError::Local(e.to_string()))
}

/// The facts for the pass behind a stale answer: fetches the clones (when [`FETCH_EVERY`] has passed)
/// beside the requests, without holding the cache's gate, then offers the result to the cache.
async fn facts_behind() -> Result<Facts, TaskError> {
    if !fetch_due() {
        return facts_now(false).await;
    }
    tokio::task::spawn_blocking(|| {
        let generation = FACTS.generation();
        let facts = gather_facts_with(&RealHost, true);
        FACTS.put_if(generation, &(), facts.clone());
        facts
    })
    .await
    .map_err(|e| TaskError::Local(e.to_string()))
}

/// `tasks` — the department's queue and board, each task with its gate verdict. Served from the last
/// run's snapshot when there is one (a changed board follows as `tasks://fresh` with
/// `{ department, view }`); without one it is computed from local git state, and the clones are
/// fetched a few seconds later behind it.
#[tauri::command]
async fn tasks<R: Runtime>(app: AppHandle<R>, department: String) -> Result<TasksView, TaskError> {
    if !pack::valid_name(&department) {
        return Err(TaskError::Invalid("department name is invalid"));
    }
    let build = {
        let department = department.clone();
        move |mode: Mode| {
            let department = department.clone();
            async move {
                let facts = match mode {
                    Mode::Inline => facts_now(false).await?,
                    Mode::Background => facts_behind().await?,
                };
                view_with(&HttpApi::from_process()?, &facts, &department).await
            }
        }
    };
    let announce = |app: AppHandle<R>, department: String| {
        move |view: &TasksView| {
            let _ = app.emit("tasks://fresh", serde_json::json!({ "department": department, "view": view }));
        }
    };
    let (view, source) = VIEW
        .get(&department, false, build.clone(), announce(app.clone(), department.clone()))
        .await?;
    if source == Source::Computed {
        VIEW.refresh_later(&department, FIRST_FETCH, build, announce(app, department.clone()));
    }
    Ok(view)
}

/// `start` — re-checks the gate, claims, writes `TASK.md`. The chat opens with `?task=<id>`.
#[tauri::command]
async fn start(id: String) -> Result<Task, TaskError> {
    let facts = facts_now(true).await?;
    let dir = tokio::task::spawn_blocking(work_dir)
        .await
        .map_err(|e| TaskError::Local(e.to_string()))??;
    let task = start_with_aware(
        &HttpApi::from_process()?,
        &facts,
        &departments_to_search(),
        &dir,
        &id,
        aware_path().as_deref(),
    )
    .await?;
    forget_facts();
    host::set_held_task(Some(&task.id)).map_err(TaskError::Local)?;
    Ok(task)
}

/// `release` — gives the task back.
#[tauri::command]
async fn release(id: String) -> Result<(), TaskError> {
    let done = release_with(&HttpApi::from_process()?, &id).await;
    forget_facts();
    done?;
    clear_held(&id);
    Ok(())
}

/// `done` — sends the task to review with a summary; the CEO closes the issue.
#[tauri::command]
async fn done(id: String, summary: String) -> Result<(), TaskError> {
    let sent = finish_with(&HttpApi::from_process()?, &id, &summary).await;
    forget_facts();
    sent?;
    clear_held(&id);
    Ok(())
}

/// `post_receipt` — sends the run receipt; the task goes to review. The chat keeps the task held
/// until `done` or `release`.
#[tauri::command]
async fn post_receipt(receipt: Receipt) -> Result<(), TaskError> {
    let dir = outbox::dir().ok_or_else(|| TaskError::Local("could not find the machine folder".into()))?;
    let sent = outbox::deliver(&HttpApi::from_process()?, &dir, receipt, outbox::now_secs()).await.map(|_| ());
    forget_facts();
    sent
}

/// `receipts_pending` — the receipts saved but not yet in kun's hands (offline, a timeout, a refusal).
#[tauri::command(async)]
fn receipts_pending() -> Vec<outbox::PendingView> {
    outbox::dir().map(|d| outbox::views(&d)).unwrap_or_default()
}

/// `receipts_retry` — tries every pending receipt now, refused ones too. Answers what is still pending.
#[tauri::command]
async fn receipts_retry() -> Result<Vec<outbox::PendingView>, TaskError> {
    let dir = outbox::dir().ok_or_else(|| TaskError::Local("could not find the machine folder".into()))?;
    outbox::flush(&HttpApi::from_process()?, &dir, outbox::now_secs(), true).await;
    Ok(outbox::views(&dir))
}

/// `receipts_discard` — forgets one pending receipt.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)] // a Tauri command takes owned arguments
fn receipts_discard(receipt_id: String) -> Vec<outbox::PendingView> {
    let Some(dir) = outbox::dir() else { return Vec::new() };
    outbox::discard(&dir, &receipt_id);
    outbox::views(&dir)
}

/// Retries what is due in the outbox; the heartbeat calls it on every tick. Publishes the pending count.
pub async fn flush_outbox(api: &impl Api) -> usize {
    let Some(dir) = outbox::dir() else { return 0 };
    if outbox::list(&dir).is_empty() {
        return 0;
    }
    outbox::flush(api, &dir, outbox::now_secs(), false).await
}

/// `submit_work` — uploads the chosen files to the CDN through kun's presigned links (progress goes down
/// `channel`), then posts the run receipt with their links and sha256 hashes; the task goes to review.
/// `summary` is the person's one line; the receipt's model is `human`. Returns the public links. A refused
/// upload or receipt comes back as kun's own reason.
#[tauri::command]
async fn submit_work(
    id: String,
    paths: Vec<String>,
    summary: String,
    next: Option<String>,
    channel: Channel<upload::SubmitEvent>,
) -> Result<Vec<String>, TaskError> {
    if !valid_task_id(&id) {
        return Err(TaskError::Invalid("task id is invalid"));
    }
    let home = dirs::home_dir().ok_or_else(|| TaskError::Local("could not find the home folder".into()))?;
    let picked = upload::pick_files(&paths, &upload::allowed_roots(&home))?;
    let api = HttpApi::from_process()?;
    let (formula, stage) = task_labels(&api, &id).await;
    let (driver, duration_ms) = tokio::task::spawn_blocking(run_facts)
        .await
        .map_err(|e| TaskError::Local(e.to_string()))?;
    let repos = task_repos(&api, &id).await;
    let (task_id, repos_owned) = (id.clone(), repos);
    let commits = tokio::task::spawn_blocking(move || task_commits(&task_id, &repos_owned, duration_ms))
        .await
        .unwrap_or_default();
    let notes = upload::Notes { driver, model: "human".to_owned(), duration_ms, summary, next, formula, stage, commits };
    let outbox_dir = outbox::dir().ok_or_else(|| TaskError::Local("could not find the machine folder".into()))?;
    let on_event: Arc<dyn Fn(upload::SubmitEvent) + Send + Sync> = Arc::new(move |e| {
        let _ = channel.send(e);
    });
    let sent = upload::submit_with(&api, &upload::put_client()?, &outbox_dir, &id, &picked, &notes, on_event).await;
    forget_facts();
    sent
}

/// `issues` — the open GitHub issues of the org, ranked for the department. Empty with a reason when
/// `gh` is missing or signed out; never an error.
#[tauri::command]
async fn issues(department: String, repos: Option<Vec<String>>) -> ghissues::IssuesView {
    ghissues::issues(&department, repos).await
}

/// The lane's generated issues: the last-known list answers at once (also right after a launch) while
/// `gh`, which takes a couple of seconds, is asked behind it.
static GENERATED: crate::ttl::swr::Swr<(String, String), ghissues::IssuesView> =
    crate::ttl::swr::Swr::new("generated-issues", std::time::Duration::from_secs(30));

/// `generated_issues` — the newest open issues kun's generators opened for a lane (department + repo). A
/// changed list follows as `issues://fresh` with `{ department, repo, view }`. Never an error: a failed
/// `gh` is an empty list with a reason, and is not kept.
#[tauri::command]
async fn generated_issues<R: Runtime>(app: AppHandle<R>, department: String, repo: String) -> ghissues::IssuesView {
    let key = (department.clone(), repo.clone());
    let build = {
        let (department, repo) = key.clone();
        move |_: Mode| {
            let (department, repo) = (department.clone(), repo.clone());
            async move { ghissues::generated(&department, &repo).await }
        }
    };
    let announce = move |view: &ghissues::IssuesView| {
        let _ = app.emit("issues://fresh", serde_json::json!({ "department": department, "repo": repo, "view": view }));
    };
    match GENERATED.get(&key, false, build, announce).await {
        Ok((view, _)) => view,
        Err(reason) => ghissues::IssuesView { issues: Vec::new(), reason: Some(reason) },
    }
}

/// `find_issue_by_text` — issues of the org mentioning `text`, created since `since` (`YYYY-MM-DD`): did the
/// accepted plan's issue get filed?
#[tauri::command]
async fn find_issue_by_text(text: String, since: Option<String>) -> Result<Vec<ghissues::Found>, ghissues::IssueError> {
    ghissues::find_issue_by_text(&text, since.as_deref()).await
}

/// `take` — assigns the issue to the signed-in GitHub account; answers who is on it now.
#[tauri::command]
async fn take(repo: String, number: u32) -> Result<Vec<ghissues::Person>, ghissues::IssueError> {
    let now = ghissues::take(&repo, number).await?;
    GENERATED.invalidate();
    Ok(now)
}

/// `assignees` — who can be assigned on `databayt/<repo>`, sorted by login.
#[tauri::command]
async fn assignees(repo: String) -> Result<Vec<ghissues::Person>, ghissues::IssueError> {
    ghissues::assignees(&repo).await
}

/// `assign` — assigns the issue to the given GitHub login; answers who is on it now.
#[tauri::command]
async fn assign(repo: String, number: u32, login: String) -> Result<Vec<ghissues::Person>, ghissues::IssueError> {
    let now = ghissues::assign(&repo, number, &login).await?;
    GENERATED.invalidate();
    Ok(now)
}

/// `reply` — comments on the issue; the text goes to `gh` on stdin.
#[tauri::command]
async fn reply(repo: String, number: u32, body: String) -> Result<(), ghissues::IssueError> {
    ghissues::reply(&repo, number, &body).await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("tasks")
        .invoke_handler(tauri::generate_handler![tasks, start, release, done, post_receipt, receipts_pending, receipts_retry, receipts_discard, submit_work, issues, generated_issues, find_issue_by_text, take, reply, assignees, assign])
        .build()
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

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;

#[cfg(test)]
mod private_marker_tests {
    use super::*;

    fn task(id: &str, private: bool) -> Task {
        Task {
            id: id.into(),
            repo: "kun".into(),
            number: 1,
            title: "t".into(),
            url: String::new(),
            department: "sales".into(),
            status: model::TaskStatus::Todo,
            holder: None,
            priority: None,
            sprint: None,
            order: 0,
            auto: false,
            kun: model::KunBlock::default(),
            after_open: Vec::new(),
            body: String::new(),
            updated_at: String::new(),
            assignee: None,
            film: None,
            formula: None,
            points: None,
            is_private: private,
        }
    }

    #[test]
    fn the_marker_follows_the_task_started_last() {
        let dir = tempfile::tempdir().unwrap();
        mark_private(dir.path(), &task("databayt/kun#1", true)).unwrap();
        assert!(task_is_private(dir.path(), "databayt/kun#1"));
        // Starting a task that is not private clears the earlier marker; clearing twice is fine.
        mark_private(dir.path(), &task("databayt/kun#2", false)).unwrap();
        assert!(!task_is_private(dir.path(), "databayt/kun#1"));
        mark_private(dir.path(), &task("databayt/kun#2", false)).unwrap();
        assert!(!dir.path().join(PRIVATE_FILE).exists());
    }
}
