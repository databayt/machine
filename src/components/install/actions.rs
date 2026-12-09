use std::sync::Arc;

use tauri::{AppHandle, Runtime, ipc::Invoke};
use tokio::sync::Notify;

use super::{
    config::ALL_TASKS,
    run::run_state,
    snapshot::InstallSnapshot,
    state::{InstallState, load_state_in, save_state_in},
    supervise::install_supervised,
    types::{InstallError, Pick, Stage},
};
use crate::brainstorm::{self, Rect};

/// `install_start` — starts the install and returns at once; progress arrives on `install:event`. One run at a
/// time. `pick` is the answer to "Which AI do you use?"; without one the saved answer is used.
///
/// # Errors
/// When a run is going, or there is no answer yet.
#[tauri::command]
async fn install_start<R: Runtime>(app: AppHandle<R>, pick: Option<Pick>) -> Result<(), InstallError> {
    let cancel = Arc::new(Notify::new());
    let pick = {
        let mut run = run_state();
        if run.snap.running {
            return Err(InstallError::Busy);
        }
        let saved = crate::pack::machine_dir().map(|d| load_state_in(&d)).unwrap_or_default();
        let Some(pick) = pick.or(run.saved.pick).or(saved.pick) else { return Err(InstallError::NeedPick) };
        // The lanes that finished survive a restart; a new pick keeps them too (the password step is the same).
        let done = if run.saved.done.is_empty() { saved.done } else { run.saved.done.clone() };
        run.saved = InstallState { pick: Some(pick), done, stage: Stage::Fetching, last_line: String::new() };
        run.snap = InstallSnapshot { running: true, stage: Stage::Fetching, pick: Some(pick), ..InstallSnapshot::default() };
        run.hydrated = true;
        run.cancel = Some(cancel.clone());
        if let Ok(dir) = crate::pack::machine_dir() {
            let _ = save_state_in(&dir, &run.saved);
        }
        pick
    };
    tauri::async_runtime::spawn(install_supervised(app, pick, cancel));
    Ok(())
}

/// `install_cancel` — stops the run that is going. True when one was.
#[tauri::command(async)]
fn install_cancel() -> bool {
    match &run_state().cancel {
        Some(c) => {
            c.notify_one();
            true
        }
        None => false,
    }
}

/// `install_state` — what the screen shows, for a reload. The first read after the app starts folds in what
/// the last run saved (the pick, and whether a run was cut short).
#[tauri::command(async)]
fn install_state() -> InstallSnapshot {
    let mut run = run_state();
    if !run.hydrated && !run.snap.running {
        run.hydrated = true;
        if let Ok(dir) = crate::pack::machine_dir() {
            let saved = load_state_in(&dir);
            saved.hydrate(&mut run.snap);
            run.saved = saved;
        }
    }
    run.snap.clone()
}

/// `install_task_place` — lays a sign-in page over `rect` (the Install screen's box) when a person must act.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // a command takes its arguments by value
fn install_task_place<R: Runtime>(app: AppHandle<R>, id: String, rect: Rect) -> Result<(), InstallError> {
    if !ALL_TASKS.contains(&id.as_str()) {
        return Err(InstallError::Web(format!("unknown sign-in page {id}")));
    }
    brainstorm::place_task(&app, &id, rect).map_err(|e| InstallError::Web(e.to_string()))
}
/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![install_start, install_cancel, install_state, install_task_place]
}
