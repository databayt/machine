use std::sync::Arc;

use tauri::{
    AppHandle, Emitter, Runtime,
    ipc::{Channel, Invoke},
};

use super::{
    cache::{VIEW, facts_behind, facts_now, forget_facts},
    claim::{aware_path, clear_held, finish_with, release_with, start_with_aware},
    config::FIRST_FETCH,
    ghissues,
    model::{Task, TasksView},
    outbox,
    page,
    page_types::IssuePage,
    queries::{
        departments_to_search,
        run_facts,
        task_commits,
        task_labels,
        task_repos,
        view_with,
        work_dir,
    },
    types::TaskError,
    upload,
    watch,
};
use crate::{
    network::{api::{Api, HttpApi}, host, model::Receipt, valid_task_id},
    pack,
    ttl::swr::{Mode, Source},
};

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
async fn issues(department: String, sub: Option<String>, repos: Option<Vec<String>>) -> ghissues::IssuesView {
    ghissues::issues(&department, sub.as_deref().unwrap_or(""), repos).await
}

/// The lane's generated issues: the last-known list answers at once (also right after a launch) while
/// `gh`, which takes a couple of seconds, is asked behind it.
static GENERATED: crate::ttl::swr::Swr<(String, String), ghissues::IssuesView> =
    crate::ttl::swr::Swr::new("generated-issues", std::time::Duration::from_secs(30));

/// `issues_watch` — `on` leases one lane's `issues` read: it is asked of `gh` every two minutes and
/// `tasks-issues/<department>/<repo>[/<sub>]://live` (names escaped, see `ttl::live::key`) carries the view when it changed.
#[tauri::command]
async fn issues_watch<R: Runtime>(app: AppHandle<R>, on: bool, department: String, repo: String, sub: Option<String>) {
    watch::issues(&app, on, department, repo, sub.unwrap_or_default());
}

/// `receipts_watch` — `on` leases the pending receipts: read every half minute, `receipts://live` carries them when they changed.
#[tauri::command]
async fn receipts_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    watch::receipts(&app, on);
}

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

/// `issue_page` — one issue as GitHub's page shows it, its HTML cleaned.
#[tauri::command]
async fn issue_page(repo: String, number: u32) -> Result<IssuePage, ghissues::IssueError> {
    page::read(&repo, number).await
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![tasks, start, release, done, post_receipt, receipts_pending, receipts_watch, receipts_retry, receipts_discard, submit_work, issues, issues_watch, generated_issues, find_issue_by_text, issue_page, take, reply, assignees, assign]
}
