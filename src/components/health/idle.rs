//! Idle relaunch: a staged update installs by itself when nobody is using the app (databayt/machine#142).
//!
//! People who never quit the app would otherwise stay on an old build. Every minute while an update is
//! staged, [`tick`] asks [`idle_relaunch`]; on a yes it leaves a marker file and restarts through the same
//! exit event the "Install and restart" button uses (Windows installs quietly there). The new process
//! reads the marker once and comes back the way the app was left, without taking focus:
//!
//! - macOS: the window stays hidden (a Dock click shows it, see [`RunEvent::Reopen`]) and the launch does
//!   not activate the app (`activate_ignoring_other_apps(false)`). Ordering a window in from an inactive
//!   app is not guaranteed to leave focus alone, so a visible window also comes back hidden.
//! - Windows: a window that was visible comes back minimized in the taskbar (`SW_MINIMIZE` shows a hidden
//!   window minimized and takes no foreground); one that was hidden stays hidden.
//! - Linux: visible comes back minimized (iconified before it is mapped), hidden stays hidden.
//!
//! A marker older than [`FRESH`] is ignored, so a failed restart never leaves the app invisible later.

use std::{
    path::PathBuf,
    sync::{
        Mutex, OnceLock, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Runtime};

use super::{busy::is_busy, staging::has_staged};

/// How long no window may have had focus before the app counts as idle.
pub(super) const UNFOCUSED_FOR: Duration = Duration::from_mins(10);
/// How often the idle check runs while an update is staged.
pub(super) const EVERY: Duration = Duration::from_mins(1);
/// A marker older than this is stale (the restart did not happen) and is ignored.
const FRESH: Duration = Duration::from_mins(10);

/// How the window comes back after an idle relaunch.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Quiet {
    /// No window: it was hidden (or the app lived in the tray or menu bar).
    Hidden,
    /// A window that was open, put back minimized.
    Minimized,
}

/// Whether to install and relaunch now. Every condition must hold: an update is staged, the person is away
/// (no focus for [`UNFOCUSED_FOR`], or every window hidden or minimized), no work is running, and the
/// system is not shutting down.
#[must_use]
#[allow(clippy::fn_params_excessive_bools)] // four independent facts, named at every call
pub fn idle_relaunch(staged: bool, unfocused_for: Duration, hidden: bool, busy: bool, shutting_down: bool) -> bool {
    staged && !busy && !shutting_down && (hidden || unfocused_for >= UNFOCUSED_FOR)
}

/// The window mode to restore: hidden when no window was open, otherwise minimized.
#[must_use]
pub(super) const fn quiet_for(any_open: bool) -> Quiet {
    if any_open { Quiet::Minimized } else { Quiet::Hidden }
}

#[derive(Serialize, Deserialize)]
struct Marker {
    mode: Quiet,
    at: u64,
}

fn marker_path() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join("org.databayt.machine").join("relaunch.json"))
}

fn secs_now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// The mode in a marker's text, when it is fresh at `now`.
#[must_use]
pub(super) fn parse_marker(text: &str, now: u64) -> Option<Quiet> {
    let m: Marker = serde_json::from_str(text).ok()?;
    (now.saturating_sub(m.at) < FRESH.as_secs()).then_some(m.mode)
}

fn write_marker(mode: Quiet) {
    let Some(path) = marker_path() else { return };
    let text = serde_json::to_string(&Marker { mode, at: secs_now() }).unwrap_or_default();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Err(e) = std::fs::write(&path, text) {
        tracing::warn!("idle relaunch marker: {e}");
    }
}

static START: OnceLock<Option<Quiet>> = OnceLock::new();
static QUIET_OVER: AtomicBool = AtomicBool::new(false);

/// How this launch comes up, read once from the marker (which is then deleted). `None` is a normal launch,
/// and from the moment the person asks for the window ([`end_quiet`]).
pub fn quiet_start() -> Option<Quiet> {
    if QUIET_OVER.load(Ordering::SeqCst) {
        return None;
    }
    *START.get_or_init(|| {
        let path = marker_path()?;
        let text = std::fs::read_to_string(&path).ok()?;
        let _ = std::fs::remove_file(&path);
        parse_marker(&text, secs_now())
    })
}

/// The person asked for the window (a Dock click): later launches of the window are normal.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))] // called only by the macOS Dock reopen
pub(super) fn end_quiet() {
    QUIET_OVER.store(true, Ordering::SeqCst);
}

/// Puts the main window back the way it was left, without activating it.
pub fn place_quiet<R: Runtime>(w: &tauri::WebviewWindow<R>, quiet: Quiet) {
    if quiet == Quiet::Hidden || cfg!(target_os = "macos") {
        return;
    }
    let _ = w.minimize();
    #[cfg(target_os = "linux")]
    let _ = w.show();
}

/// When focus was last lost; reset every time a window loses it.
static LOST_FOCUS: Mutex<Option<Instant>> = Mutex::new(None);
/// True once the process is exiting for any reason other than our own restart (a quit, a log out, a shutdown).
static SHUTTING_DOWN: AtomicBool = AtomicBool::new(false);

fn lost_focus() -> std::sync::MutexGuard<'static, Option<Instant>> {
    LOST_FOCUS.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Feeds window and exit events to the idle clock. Called from `on_run_event`.
pub(super) fn on_event<R: Runtime>(app: &AppHandle<R>, event: &tauri::RunEvent) {
    match event {
        tauri::RunEvent::WindowEvent { event: tauri::WindowEvent::Focused(false), .. } => {
            *lost_focus() = Some(Instant::now());
        }
        tauri::RunEvent::ExitRequested { code, .. } if *code != Some(tauri::RESTART_EXIT_CODE) => {
            SHUTTING_DOWN.store(true, Ordering::SeqCst);
        }
        tauri::RunEvent::Exit => SHUTTING_DOWN.store(true, Ordering::SeqCst),
        // A Dock click with no window open: the person wants the app, so a quiet start ends here.
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { has_visible_windows: false, .. } => {
            end_quiet();
            crate::show_main(app);
        }
        _ => {
            let _ = app;
        }
    }
}

/// What the windows look like right now: (any focused, any open, how long since focus was lost).
fn presence<R: Runtime>(app: &AppHandle<R>) -> (bool, bool, Duration) {
    let (mut focused, mut open) = (false, false);
    for w in app.webview_windows().values() {
        focused |= w.is_focused().unwrap_or(false);
        open |= w.is_visible().unwrap_or(false) || w.is_minimized().unwrap_or(false);
    }
    let since = lost_focus().get_or_insert_with(Instant::now).elapsed();
    (focused, open, if focused { Duration::ZERO } else { since })
}

/// One idle check: relaunches into the staged update when the person is away.
pub(super) fn tick<R: Runtime>(app: &AppHandle<R>) {
    let (focused, open, unfocused_for) = presence(app);
    // Every window hidden or minimized: nothing visible is in use. A minimized window is "open" here only
    // to pick the mode it comes back in, so ask the windows again for the hidden test.
    let all_away = !focused
        && app.webview_windows().values().all(|w| !w.is_visible().unwrap_or(false) || w.is_minimized().unwrap_or(false));
    if !idle_relaunch(has_staged(), unfocused_for, all_away, is_busy(), SHUTTING_DOWN.load(Ordering::SeqCst)) {
        return;
    }
    let mode = quiet_for(open);
    tracing::info!(?mode, unfocused_secs = unfocused_for.as_secs(), "update staged and the app is idle: relaunching");
    write_marker(mode);
    app.request_restart();
}

#[cfg(test)]
#[path = "idle_test.rs"]
mod tests;
