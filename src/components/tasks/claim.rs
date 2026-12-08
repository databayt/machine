use std::{fs, path::{Path, PathBuf}};

use super::{
    config::{PRIVATE_FILE, SEED_FILE},
    model::{Context, ReadyState, Task, TaskDetail},
    queries::{find_task, work_dir},
    readiness::{self, Facts},
    types::TaskError,
};
use crate::network::{api::{self, Api, ApiError}, host, model::Receipt, valid_task_id};

/// Whether the task started in `dir` is private: its marker names this very id. A task started
/// before the marker existed has none, so it reads as not private here (the department's and the
/// formula's class still apply).
#[must_use]
pub fn task_is_private(dir: &Path, id: &str) -> bool {
    fs::read_to_string(dir.join(PRIVATE_FILE)).is_ok_and(|t| t.trim() == id)
}

/// Keeps the marker in step with the task just started: written when it is private, removed when not,
/// so a marker left by an earlier task can never apply to this one.
pub(super) fn mark_private(dir: &Path, task: &Task) -> std::io::Result<()> {
    if task.is_private {
        fs::write(dir.join(PRIVATE_FILE), &task.id)
    } else {
        match fs::remove_file(dir.join(PRIVATE_FILE)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        }
    }
}

/// A refusal arrives as `{ error, detail? }`: always on a 409, and on any other 4xx that carries one.
/// The reason is the server's, word then detail, so the person reads what kun said.
pub(super) fn refusal(err: ApiError) -> TaskError {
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

/// The machine-wide state file a run's seed quotes from: `KUN_AWARE`, else `~/.claude/state/aware.md`.
pub(super) fn aware_path() -> Option<PathBuf> {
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

/// Forgets the held task and its seed, when they are `id`'s.
pub(super) fn clear_held(id: &str) {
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
