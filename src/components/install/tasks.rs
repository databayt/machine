use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
};

use serde_json::json;
use tauri::{AppHandle, Runtime};

use super::{
    config::{AUTH_TASKS, GITHUB_DEVICE_URL, GITHUB_TASK, MAX_ADAPTER_BYTES, POLL_EVERY},
    poll::{Action, Poll, task_state_from},
    run::publish,
    types::{InstallEvent, TaskKind},
};
use crate::brainstorm::{self, TaskPage};

/// The task page that signs a driver in.
#[must_use]
pub fn task_for_driver(driver: &str) -> Option<&'static str> {
    match driver {
        "claude" => Some("claude-login"),
        "codex" => Some("codex-device"),
        "agy" => Some("agy-login"),
        _ => None,
    }
}
/// One task page to open and drive.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TaskJob {
    pub id: String,
    /// The sign-in address the script printed (https), or `None` to use the task index's.
    pub url: Option<String>,
    /// The input `step()` gets: `{code}` when there is a code, else `{}`.
    pub input: serde_json::Value,
}

impl TaskJob {
    #[must_use]
    pub fn auth(task: &str, url: &str, code: Option<&str>) -> Self {
        Self { id: task.to_owned(), url: Some(url.to_owned()), input: code.map_or_else(|| json!({}), |c| json!({ "code": c })) }
    }

    #[must_use]
    pub fn github(code: &str) -> Self {
        Self { id: GITHUB_TASK.to_owned(), url: None, input: json!({ "code": code }) }
    }
}
struct TasksInner {
    stops: Mutex<BTreeMap<String, Arc<AtomicBool>>>,
}

impl Drop for TasksInner {
    fn drop(&mut self) {
        for stop in self.stops.lock().unwrap_or_else(PoisonError::into_inner).values() {
            stop.store(true, Ordering::SeqCst);
        }
    }
}
/// Opens and polls task pages, at most one per id; every lane shares one.
pub(super) struct Tasks<R: Runtime> {
    app: AppHandle<R>,
    root: PathBuf,
    inner: Arc<TasksInner>,
}
impl<R: Runtime> Clone for Tasks<R> {
    fn clone(&self) -> Self {
        Self { app: self.app.clone(), root: self.root.clone(), inner: self.inner.clone() }
    }
}
impl<R: Runtime> Tasks<R> {
    pub(super) fn new(app: AppHandle<R>, root: PathBuf) -> Self {
        Self { app, root, inner: Arc::new(TasksInner { stops: Mutex::new(BTreeMap::new()) }) }
    }

    pub(super) fn start(&self, job: TaskJob) {
        // A new request for the same page replaces the old loop.
        self.stop(&job.id);
        let stop = Arc::new(AtomicBool::new(false));
        self.inner.stops.lock().unwrap_or_else(PoisonError::into_inner).insert(job.id.clone(), stop.clone());
        let (app, root) = (self.app.clone(), self.root.clone());
        tauri::async_runtime::spawn(async move { task_loop(app, root, job, stop).await });
    }

    pub(super) fn stop(&self, id: &str) {
        if let Some(stop) = self.inner.stops.lock().unwrap_or_else(PoisonError::into_inner).remove(id) {
            stop.store(true, Ordering::SeqCst);
        }
    }

    /// The brain's sign-in pages end with its lane.
    pub(super) fn stop_all_brain(&self) {
        for id in AUTH_TASKS {
            self.stop(id);
        }
    }
}
/// The adapter and address of a task page: kun's own copy once kun is cloned, else the fetched one. The
/// address is the one the script printed when it gave one, else the task index's, else GitHub's own.
pub(super) fn task_sources(kun: &Path, root: &Path, id: &str, url: Option<&str>) -> (Option<String>, Option<TaskPage>) {
    let read_js = |dir: &Path| -> Option<String> {
        let path = dir.join(format!("{id}.js"));
        if std::fs::metadata(&path).ok()?.len() > MAX_ADAPTER_BYTES {
            return None;
        }
        std::fs::read_to_string(path).ok().filter(|s| !s.trim().is_empty())
    };
    let kun_dir = kun.join("scripts/web/tasks");
    let fetched = root.join("web/tasks");
    let adapter = read_js(&kun_dir).or_else(|| read_js(&fetched));
    let page = url
        .filter(|u| u.starts_with("https://") && brainstorm::valid_task_id(id))
        .map(|u| TaskPage { id: id.to_owned(), url: u.to_owned() })
        .or_else(|| {
            [kun_dir, fetched]
                .iter()
                .filter_map(|d| std::fs::read_to_string(d.join("index.json")).ok())
                .filter_map(|t| brainstorm::parse_task_index(&t).ok())
                .flat_map(IntoIterator::into_iter)
                .find(|p| p.id == id)
        })
        .or_else(|| (id == GITHUB_TASK).then(|| TaskPage { id: id.to_owned(), url: GITHUB_DEVICE_URL.to_owned() }));
    (adapter, page)
}
async fn task_loop<R: Runtime>(app: AppHandle<R>, root: PathBuf, job: TaskJob, stop: Arc<AtomicBool>) {
    let id = job.id.clone();
    let say = |state: TaskKind, detail: &str| publish(&app, &InstallEvent::Task { id: id.clone(), state, detail: detail.to_owned() });
    let (adapter, page) = task_sources(&crate::engine::kun_dir(), &root, &id, job.url.as_deref());
    let (Some(adapter), Some(page)) = (adapter, page) else {
        // No adapter or address: the screen shows the code and the link, big, with Copy.
        say(TaskKind::Error, "The sign-in page could not be loaded here. Use the link and the code on this screen.");
        return;
    };
    if let Err(e) = brainstorm::open_task(&app, &page, &adapter) {
        tracing::debug!("the sign-in page did not open: {e}");
        say(TaskKind::Error, "The sign-in page did not open. Use the link and the code on this screen.");
        return;
    }
    let mut poll = Poll::default();
    while !stop.load(Ordering::SeqCst) {
        tokio::time::sleep(POLL_EVERY).await;
        if stop.load(Ordering::SeqCst) {
            break;
        }
        let seen = brainstorm::eval_task(&app, &id, brainstorm::TASK_STATE_SCRIPT.to_owned()).await.ok().map(|v| task_state_from(&v));
        match poll.next(seen.as_ref()) {
            Action::Wait => {}
            Action::Step => {
                let _ = brainstorm::eval_task(&app, &id, brainstorm::task_step_script(&job.input)).await;
            }
            Action::Front(detail) => {
                say(TaskKind::YourTurn, &detail);
                brainstorm::bring_to_front(&app);
            }
            Action::Close => break,
            Action::Fail(detail) => {
                say(TaskKind::Error, &detail);
                brainstorm::hide_task(&app, &id);
                return;
            }
        }
    }
    brainstorm::close_task(&app, &id);
    say(TaskKind::Done, "");
}
