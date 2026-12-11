//! The jobs that are running, so `stop` can reach them, and how a job is built.

use std::{
    collections::HashMap,
    sync::{LazyLock, Mutex, PoisonError},
};

use tokio::sync::oneshot;

use crate::driver::{DriverKind, Job, PermissionMode};

use super::types::ChatError;

type Cancel = oneshot::Sender<()>;

/// Running jobs, so `stop` can reach them.
static RUNNING: LazyLock<Mutex<HashMap<String, Cancel>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

/// Removes the job from [`RUNNING`] however the run ends.
pub(super) struct Registration(String, crate::health::Busy, crate::host::Awake);

impl Drop for Registration {
    fn drop(&mut self) {
        RUNNING
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(&self.0);
    }
}

pub(super) fn register(job_id: &str, cancel: Cancel) -> Result<Registration, ChatError> {
    let mut map = RUNNING.lock().unwrap_or_else(PoisonError::into_inner);
    if map.contains_key(job_id) {
        return Err(ChatError::Duplicate);
    }
    map.insert(job_id.to_owned(), cancel);
    Ok(Registration(job_id.to_owned(), crate::health::busy(), crate::host::awake()))
}

/// Asks a running job to stop. False when no such job is running.
#[must_use]
pub fn cancel(job_id: &str) -> bool {
    let sender = RUNNING
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .remove(job_id);
    sender.is_some_and(|tx| tx.send(()).is_ok())
}

pub(super) fn valid_job_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub(super) fn build_job(
    job_id: &str,
    driver: DriverKind,
    prompt: String,
    cwd: String,
    session: Option<String>,
    extra_args: Vec<String>,
    env: Vec<(String, String)>,
) -> Result<Job, ChatError> {
    if !valid_job_id(job_id) {
        return Err(ChatError::BadJobId);
    }
    Ok(Job {
        seat: None,
        thread: None,
        job_id: job_id.to_owned(),
        driver,
        prompt,
        cwd,
        session,
        timeout_secs: None,
        extra_args,
        env,
        permission_mode: PermissionMode::Auto,
    })
}

/// The session title: the first prompt, one line, at most 60 characters.
pub(super) fn title_from(prompt: &str) -> String {
    let line = prompt.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut title: String = line.chars().take(60).collect();
    if line.chars().count() > 60 {
        title.push('…');
    }
    if title.is_empty() {
        "…".into()
    } else {
        title
    }
}

/// The session title: `title` when it is not blank (the UI sends a short sentence for a long
/// filled formula), else the prompt's first characters.
pub(super) fn session_title(prompt: &str, title: Option<&str>) -> String {
    title.filter(|t| !t.trim().is_empty()).map_or_else(|| title_from(prompt), title_from)
}
