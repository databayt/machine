use std::{
    path::Path,
    sync::{
        Arc, LazyLock, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
};

use tauri::{Runtime, ipc::Invoke};

use super::{
    catalog::{self, Dirs},
    install::{InstallError, Plan, check_fit, ctx_of, install_files},
    serve,
    status::{RunView, Status, status, status_of},
    store::remove_files,
};
use crate::{
    front::Reply,
    settings::{self, FrontMode},
    voice::model::models_dir,
};

// ---- the running install -------------------------------------------------------------------------------------------

struct Run {
    view: RunView,
    pause: Arc<AtomicBool>,
}

static RUN: LazyLock<Mutex<Run>> = LazyLock::new(|| Mutex::new(Run { view: RunView::default(), pause: Arc::new(AtomicBool::new(false)) }));

fn run() -> std::sync::MutexGuard<'static, Run> {
    RUN.lock().unwrap_or_else(PoisonError::into_inner)
}

fn dirs() -> Option<Dirs> {
    Some(Dirs::new(&settings::machine_dir().ok()?, models_dir()))
}

fn free_space(p: &Path) -> u64 {
    fs4::available_space(p).unwrap_or(u64::MAX)
}

/// `local_status` — where the download is.
#[tauri::command(async)]
fn local_status() -> Status {
    let Some(dirs) = dirs() else { return status("failed", 0, 0, Some("no_home".into()), None) };
    status_of(&dirs, catalog::asset_here(), &run().view)
}

/// `local_install` — start the download, or resume it, or time the installed model again. Does nothing while it runs.
#[tauri::command(async)]
fn local_install() -> Status {
    let (Some(dirs), Some(asset)) = (dirs(), catalog::asset_here()) else { return local_status() };
    let pause = {
        let mut r = run();
        if r.view.active {
            drop(r);
            return local_status();
        }
        r.view = RunView { active: true, checking: false, error: None };
        r.pause = Arc::new(AtomicBool::new(false));
        Arc::clone(&r.pause)
    };
    tauri::async_runtime::spawn(async move {
        let plan = Plan::real(asset);
        let result = install_files(&dirs, &plan, &pause, &free_space, &|_| {}).await;
        let outcome = match result {
            Ok(()) => {
                run().view.checking = true;
                check_fit(&dirs).await.map(|_| ()).map_err(str::to_owned)
            }
            Err(InstallError::Paused) => Ok(()),
            Err(e) => Err(e.reason().to_owned()),
        };
        let mut r = run();
        r.view = RunView { active: false, checking: false, error: outcome.err() };
    });
    local_status()
}

/// `local_pause` — stop the download where it is; the partial file stays, and Resume continues it.
#[tauri::command(async)]
fn local_pause() {
    run().pause.store(true, Ordering::SeqCst);
}

/// `local_remove` — delete what this feature downloaded (see [`remove_files`]). Refused while a download runs.
#[tauri::command(async)]
fn local_remove() -> Result<Status, String> {
    // Held until the files are gone: commands run side by side, and an install must not start into a folder being deleted.
    let mut r = run();
    if r.view.active {
        return Err("busy".into());
    }
    let dirs = dirs().ok_or("no_home")?;
    remove_files(&dirs, catalog::asset_here()).map_err(|e| e.to_string())?;
    r.view = RunView::default();
    drop(r);
    Ok(local_status())
}

/// Whether this setting lets a message reach the 2B: every one but `off`.
#[must_use]
pub const fn uses_local(mode: FrontMode) -> bool {
    !matches!(mode, FrontMode::Off)
}

/// Why the 2B cannot be used right now, or the details to use it.
fn usable() -> Result<serve::Ctx, &'static str> {
    let dirs = dirs().ok_or("not_installed")?;
    match status_of(&dirs, catalog::asset_here(), &RunView::default()).state {
        "ready" => ctx_of(&dirs).ok_or("not_installed"),
        "slow" => Err("too_slow"),
        _ => Err("not_installed"),
    }
}

/// `local_call` — the decision on the 2B; any other op is refused (`bad_request`). Never fails the caller: the reply says why it could not help.
/// Any setting but `off` may ask (`haiku` asks only after Haiku was not connected: the page decides), only when it is installed and fit, and only to 127.0.0.1.
#[tauri::command]
async fn local_call(op: String, text: String, dept: Option<String>) -> Reply {
    let mode = settings::load().map(|s| s.front).unwrap_or_default();
    if !uses_local(mode) {
        return Reply::fail("setting", 0);
    }
    match usable() {
        Ok(ctx) => serve::ask(serve::supervisor(), &ctx, &op, &text, dept.as_deref(), serve::LIMIT).await,
        Err(why) => Reply::fail(why, 0),
    }
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![local_status, local_install, local_pause, local_remove, local_call]
}
