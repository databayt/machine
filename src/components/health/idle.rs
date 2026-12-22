//! Idle relaunch: a staged update installs by itself when nobody is using the app (databayt/machine#142).
//!
//! Nobody is asked and nothing announces it (databayt/machine#293). Every minute while an update is staged,
//! [`tick`] looks for a moment when the person is away: no window is in use ([`idle_relaunch`]), or Kun is in
//! front but nobody has touched the computer ([`left_alone`]; Kun opens in full screen, so on many computers it
//! never loses focus). Running work ([`super::busy`]) and anything unsaved on the page ([`super::place`]) hold
//! it off. Then it leaves a marker file and restarts through the exit event "Restart now" uses (Windows
//! installs quietly there). The new process reads the marker once and opens on the same page:
//!
//! - Kun was in front and the person left: an ordinary launch, in front again.
//! - macOS: otherwise the window stays hidden until the person goes to Kun (a Dock click, see
//!   [`RunEvent::Reopen`], or Cmd-Tab, see [`show_when_active`]) and the launch does not activate the app
//!   (`activate_ignoring_other_apps(false)`). Ordering a window in from an inactive app is not guaranteed to
//!   leave focus alone, so a visible window also comes back hidden.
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

use super::{busy::is_busy, place, staging::staged_version, tried};

/// How long no window may have had focus before the app counts as idle.
pub(super) const UNFOCUSED_FOR: Duration = Duration::from_mins(10);
/// How long nobody may have touched the computer before a window still in front counts as left.
pub(super) const UNTOUCHED_FOR: Duration = Duration::from_mins(15);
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

/// Whether the person left Kun in front and walked away: `idle_secs` since the last key or mouse on the whole
/// computer. Unknown (Linux) is a no.
#[must_use]
pub(super) fn left_alone(focused: bool, idle_secs: Option<f64>) -> bool {
    focused && idle_secs.is_some_and(|s| s >= UNTOUCHED_FOR.as_secs_f64())
}

/// The window mode to restore: hidden when no window was open, otherwise minimized.
#[must_use]
pub(super) const fn quiet_for(any_open: bool) -> Quiet {
    if any_open { Quiet::Minimized } else { Quiet::Hidden }
}

#[derive(Serialize, Deserialize)]
pub(super) struct Marker {
    /// `None`: Kun was in front, so it opens in front.
    pub mode: Option<Quiet>,
    pub at: u64,
    /// The page the person was on.
    #[serde(default)]
    pub url: Option<String>,
}

fn marker_path() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join("org.databayt.machine").join("relaunch.json"))
}

fn secs_now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// A marker's text, when it is fresh at `now`.
#[must_use]
pub(super) fn parse_marker(text: &str, now: u64) -> Option<Marker> {
    let m: Marker = serde_json::from_str(text).ok()?;
    (now.saturating_sub(m.at) < FRESH.as_secs()).then_some(m)
}

/// Remembers how and where the app was left, for the launch that follows a restart.
pub(super) fn write_marker(mode: Option<Quiet>) {
    let Some(path) = marker_path() else { return };
    let text = serde_json::to_string(&Marker { mode, at: secs_now(), url: place::url() }).unwrap_or_default();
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
    // A rehearsal of the chat plays without a window: it must not take the screen from whoever works here.
    if crate::chat::rehearsing() {
        return Some(Quiet::Hidden);
    }
    *START.get_or_init(|| {
        let path = marker_path()?;
        let text = std::fs::read_to_string(&path).ok()?;
        let _ = std::fs::remove_file(&path);
        let marker = parse_marker(&text, secs_now())?;
        place::keep_back(marker.url);
        marker.mode
    })
}

/// The person asked for the window (a Dock click, Cmd-Tab): later launches of the window are normal.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))] // called only on macOS
pub(super) fn end_quiet() {
    QUIET_OVER.store(true, Ordering::SeqCst);
}

/// After a quiet launch, shows the window as soon as the person switches to Kun. Cmd-Tab sends no reopen event,
/// so without this Kun would come to the front with no window.
#[cfg(target_os = "macos")]
#[allow(unsafe_code, reason = "one Foundation call through the objc2 bindings, with AppKit's own notification name")]
fn show_when_active<R: Runtime>(app: &AppHandle<R>) {
    use objc2_app_kit::NSApplicationDidBecomeActiveNotification;
    use objc2_foundation::{NSNotification, NSNotificationCenter};

    let app = app.clone();
    let on_active = block2::RcBlock::new(move |_: std::ptr::NonNull<NSNotification>| {
        if quiet_start().is_some() {
            end_quiet();
            crate::show_main(&app);
        }
    });
    // SAFETY: the name is AppKit's own constant, the block takes the one argument the center passes, and with no
    // queue it runs on the posting thread, which for this notification is the main one.
    let observer = unsafe {
        NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
            Some(NSApplicationDidBecomeActiveNotification),
            None,
            None,
            &on_active,
        )
    };
    // Kept for the life of the app: it does nothing after the first time.
    std::mem::forget(observer);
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
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Ready if quiet_start().is_some() => show_when_active(app),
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

/// Work, or something on the page, that a restart would cut.
fn blocked() -> bool {
    is_busy() || place::held()
}

/// One idle check: relaunches into the staged update when the person is away. `nth` counts the checks.
pub(super) async fn tick<R: Runtime>(app: &AppHandle<R>, nth: u64) {
    let Some(version) = staged_version() else { return };
    if blocked() || tried::tried(&version) {
        return;
    }
    let (focused, open, unfocused_for) = presence(app);
    // Every window hidden or minimized: nothing visible is in use. A minimized window is "open" here only
    // to pick the mode it comes back in, so ask the windows again for the hidden test.
    let all_away = !focused
        && app.webview_windows().values().all(|w| !w.is_visible().unwrap_or(false) || w.is_minimized().unwrap_or(false));
    let mode = if idle_relaunch(true, unfocused_for, all_away, false, SHUTTING_DOWN.load(Ordering::SeqCst)) {
        Some(quiet_for(open))
    } else {
        // The Windows probe starts a PowerShell: every fifth minute is enough.
        if !focused || (cfg!(windows) && !nth.is_multiple_of(5)) {
            return;
        }
        let idle = tauri::async_runtime::spawn_blocking(|| crate::network::resources::idle_secs(&crate::network::resources::RealProbe)).await;
        // The probe takes a moment: work may have started, or the system begun to shut down.
        if !left_alone(focused, idle.ok().flatten()) || blocked() || SHUTTING_DOWN.load(Ordering::SeqCst) {
            return;
        }
        None
    };
    tracing::info!(?mode, unfocused_secs = unfocused_for.as_secs(), "update staged and the person is away: relaunching");
    if !tried::remember(&version) {
        return;
    }
    write_marker(mode);
    app.request_restart();
}

#[cfg(test)]
#[path = "idle_test.rs"]
mod tests;
