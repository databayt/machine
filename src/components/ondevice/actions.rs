use std::{
    path::Path,
    time::Duration,
    sync::{
        Arc, LazyLock, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
};

use tauri::{Runtime, ipc::Invoke};

use super::{
    catalog::{self, Dirs},
    fit,
    install::{InstallError, Plan, check_fit, ctx_of, install_files},
    serve,
    status::{RunView, Status, status, status_of},
    store::remove_files,
};
use crate::{
    front::Reply,
    settings::{self, FrontMode, Settings},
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
    Status { serving: serve::serving(serve::supervisor(), serve::PORT), ..status_of(&dirs, catalog::asset_here(), &run().view) }
}

/// Whether the model should come down by itself or be left alone: set by Download (on) and Remove (off). A save that fails is
/// not worth failing the command for.
fn remember_auto(on: bool) {
    let (Ok(dir), Ok(s)) = (settings::machine_dir(), settings::load()) else { return };
    if s.local_auto != on {
        let _ = settings::save_in(&dir, Settings { local_auto: on, ..s });
    }
}

/// `local_install` — start the download, or resume it, or time the installed model again. Does nothing while it runs.
#[tauri::command(async)]
fn local_install() -> Status {
    remember_auto(true);
    start_install()
}

/// The install itself, shared by the command and the automatic download.
pub(super) fn start_install() -> Status {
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
    remember_auto(false);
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

/// The report judge's label on the 2B, for callers inside the app. Same gates as `local_call`: any setting but `off`, installed and fit.
pub async fn local_report(text: &str) -> Reply {
    if !uses_local(settings::load().map(|s| s.front).unwrap_or_default()) {
        return Reply::fail("setting", 0);
    }
    match usable() {
        Ok(ctx) => serve::ask(serve::supervisor(), &ctx, "report", text, None, serve::LIMIT).await,
        Err(why) => Reply::fail(why, 0),
    }
}

/// A plain reply from the 2B for a spoken conversation (`voice::talk`), when it is installed and fit. Same gates as `local_report`.
///
/// # Errors
/// The reason it could not answer: `setting`, `not_installed`, `too_slow`, or the call's own.
pub async fn local_chat(messages: &[serde_json::Value]) -> Result<String, &'static str> {
    if !uses_local(settings::load().map(|s| s.front).unwrap_or_default()) {
        return Err("setting");
    }
    let ctx = usable()?;
    serve::chat(serve::supervisor(), &ctx, messages, 200, serve::LIMIT).await
}

/// `local_warm` — start the 2B now and give it one fixed decision, so the first real message finds it ready. Returns whether a
/// warm-up was begun; false (and nothing done) when the setting is `off`, it is not installed and fit, it is already
/// serving, memory is short, or another warm-up is running. The warm-up itself runs in the background and never fails the caller.
#[tauri::command]
async fn local_warm() -> bool {
    if !uses_local(settings::load().map(|s| s.front).unwrap_or_default()) {
        return false;
    }
    let Ok(ctx) = usable() else { return false };
    if serve::serving(serve::supervisor(), ctx.port) || fit::free_mb().await.is_some_and(|f| f < fit::MIN_FREE_MB) {
        return false;
    }
    if WARMING.swap(true, Ordering::SeqCst) {
        return false;
    }
    tauri::async_runtime::spawn(async move {
        let _ = serve::warm(serve::supervisor(), &ctx).await;
        WARMING.store(false, Ordering::SeqCst);
    });
    true
}

/// `local_next` — the message the person is likely to type next, from the conversation so far (`<person>…</person>` and
/// `<agent>…</agent>` turns). `null` for anything but a clean prediction, and always when the 2B is not already running: it
/// is never started for this.
#[tauri::command]
async fn local_next(conversation: String) -> Option<String> {
    if !uses_local(settings::load().map(|s| s.front).unwrap_or_default()) {
        return None;
    }
    let ctx = usable().ok()?;
    serve::next(serve::supervisor(), &ctx, &conversation, NEXT_LIMIT).await
}

/// The time a next-message prediction gets, wait included.
const NEXT_LIMIT: Duration = Duration::from_secs(8);

/// Two warm-ups at once would only queue behind each other.
static WARMING: AtomicBool = AtomicBool::new(false);

/// Downloads the model by itself, once, on a computer that has not been asked and has room. Called after the app has been up
/// for a while; never resumes what the person paused and never retries a failure (those states are not `none`).
pub(super) async fn auto_install() {
    let Ok(s) = settings::load() else { return };
    let (Some(dirs), Some(asset)) = (dirs(), catalog::asset_here()) else { return };
    let state = status_of(&dirs, Some(asset), &run().view).state;
    let need = catalog::MODEL_SIZE + asset.size + super::auto::SPARE;
    let free_disk = free_space(existing(&dirs.models));
    // Nobody reads first messages with the setting `off`: 1.6 GB for nothing.
    if uses_local(s.front) && super::auto::should_auto_install(s.local_auto, state, free_disk, need, fit::free_mb().await) {
        let _ = start_install();
    }
}

fn existing(p: &Path) -> &Path {
    p.ancestors().find(|a| a.exists()).unwrap_or(p)
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![local_status, local_install, local_pause, local_remove, local_call, local_warm, local_next]
}
