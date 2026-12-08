use std::sync::{Arc, LazyLock, Mutex, PoisonError};

use tauri::{AppHandle, Emitter, Runtime};
use tokio::sync::Notify;

use super::{
    snapshot::InstallSnapshot,
    state::{InstallState, save_state_in},
    types::InstallEvent,
    validation::valid_user,
};

pub(super) struct Run {
    pub(super) snap: InstallSnapshot,
    pub(super) cancel: Option<Arc<Notify>>,
    pub(super) saved: InstallState,
    /// The saved file was read into the snapshot (once per app session).
    pub(super) hydrated: bool,
}
static RUN: LazyLock<Mutex<Run>> =
    LazyLock::new(|| Mutex::new(Run { snap: InstallSnapshot::default(), cancel: None, saved: InstallState::default(), hydrated: false }));
pub(super) fn run_state() -> std::sync::MutexGuard<'static, Run> {
    RUN.lock().unwrap_or_else(PoisonError::into_inner)
}
/// Records the event and tells the screen. `lane` is the script it came from.
pub(super) fn publish_from<R: Runtime>(app: &AppHandle<R>, lane: &str, event: &InstallEvent) {
    let write = {
        let mut run = run_state();
        run.snap.apply_in(lane, event);
        run.saved.observe(event).then(|| run.saved.clone())
    };
    if let Some(state) = write
        && let Ok(dir) = crate::pack::machine_dir()
        && let Err(e) = save_state_in(&dir, &state)
    {
        tracing::debug!("could not save the install state: {e}");
    }
    let _ = app.emit("install:event", event);
}
pub(super) fn publish<R: Runtime>(app: &AppHandle<R>, event: &InstallEvent) {
    publish_from(app, "user", event);
}
/// A lane finished: a restart will not run it again.
pub(super) fn mark_done(lane: &str) {
    let state = {
        let mut run = run_state();
        run.saved.done.insert(lane.to_owned());
        run.saved.clone()
    };
    if let Ok(dir) = crate::pack::machine_dir() {
        let _ = save_state_in(&dir, &state);
    }
}
pub(super) fn current_user() -> Option<String> {
    let name = std::env::var("USER")
        .or_else(|_| std::env::var("USERNAME"))
        .ok()
        .or_else(|| dirs::home_dir().and_then(|h| h.file_name().map(|n| n.to_string_lossy().into_owned())))?;
    valid_user(&name).then_some(name)
}
