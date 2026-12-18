//! The Computer page in Settings: the switch, the permissions, the talk key, the apps Kun may use, the planner and
//! what Kun did lately. The switch works only in a developer's build (or with `KUN_DIVE=1`) until the owner releases
//! the feature.

use std::{
    collections::VecDeque,
    sync::{
        Mutex, OnceLock, PoisonError,
        atomic::Ordering,
    },
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager as _, Runtime, State};

use super::{
    actions::{Dive, SWITCH},
    types::{DiveStatus, Grant, LogLine, Notice, Pane, Planner},
};

/// How many lines the activity log keeps.
const LOG_MAX: usize = 50;
const FILE: &str = "dive.json";

/// What the person chose on the page. `on: None`: they never touched the switch.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
struct Saved {
    #[serde(default)]
    on: Option<bool>,
    #[serde(default)]
    planner: Planner,
}

fn path() -> Option<std::path::PathBuf> {
    crate::pack::machine_dir().ok().map(|d| d.join(FILE))
}

/// Read once.
fn saved() -> &'static Mutex<Saved> {
    static SAVED: OnceLock<Mutex<Saved>> = OnceLock::new();
    SAVED.get_or_init(|| Mutex::new(path().and_then(|p| std::fs::read(p).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()))
}

fn now() -> Saved {
    *saved().lock().unwrap_or_else(PoisonError::into_inner)
}

/// Who plans the next request.
pub(super) fn planner() -> Planner {
    now().planner
}

fn asked_for() -> bool {
    std::env::var(SWITCH).is_ok_and(|v| v == "1")
}

/// The switch may be used: a developer's build, or the variable is set.
pub(super) fn available() -> bool {
    cfg!(debug_assertions) || asked_for()
}

/// The person's choice wins over the variable, so the switch can always turn it off.
const fn decide(available: bool, asked_for: bool, choice: Option<bool>) -> bool {
    available
        && match choice {
            Some(c) => c,
            None => asked_for,
        }
}

/// Computer use is on.
pub(super) fn on() -> bool {
    decide(available(), asked_for(), now().on)
}

fn save(change: impl FnOnce(&mut Saved)) -> Result<(), String> {
    let failed = |e: std::io::Error| format!("could not save the choice: {e}");
    let p = path().ok_or("no folder for Kun's settings")?;
    let mut next = now();
    change(&mut next);
    let body = serde_json::to_vec(&next).map_err(|e| e.to_string())?;
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir).map_err(failed)?;
    }
    std::fs::write(p, body).map_err(failed)?;
    *saved().lock().unwrap_or_else(PoisonError::into_inner) = next;
    Ok(())
}

/// Keeps a line for the log. Progress replaces the request's last line, so the log shows one line a request.
pub(super) fn record(log: &mut VecDeque<LogLine>, n: &Notice) {
    let at = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX));
    let line = LogLine { request: n.request, phase: n.phase, text: n.text.clone(), at };
    match log.front_mut() {
        Some(last) if last.request == n.request => *last = line,
        _ => log.push_front(line),
    }
    log.truncate(LOG_MAX);
}

/// Kun refuses to start where it cannot hear Esc: on a Mac, until the other systems have a listener.
pub(super) const fn needs_ear() -> bool {
    cfg!(target_os = "macos")
}

fn grants() -> Vec<Grant> {
    #[cfg(target_os = "macos")]
    {
        let p = crate::computer::desk::permissions();
        vec![
            Grant { pane: Pane::Accessibility, granted: Some(p.accessibility) },
            Grant { pane: Pane::Screen, granted: Some(p.screen_recording) },
            Grant { pane: Pane::Input, granted: Some(super::tap_macos::allowed()) },
            // macOS asks the first time fn is held; Kun says so if it was refused.
            Grant { pane: Pane::Microphone, granted: None },
        ]
    }
    #[cfg(not(target_os = "macos"))]
    Vec::new()
}

pub(super) fn status(dive: &Dive) -> DiveStatus {
    let listening = dive.listening.load(Ordering::SeqCst);
    DiveStatus {
        available: available(),
        on: on(),
        ready: on() && (listening || !needs_ear()),
        talk_key: cfg!(all(target_os = "macos", feature = "voice")).then(|| "fn".to_owned()),
        grants: grants(),
        apps: dive.board.remembered(),
        planner: planner(),
        planners: installed(),
        log: dive.log().iter().cloned().collect(),
    }
}

/// `dive_status` — everything the Computer page shows.
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its State by value")]
pub(super) fn dive_status(dive: State<'_, Dive>) -> DiveStatus {
    status(&dive)
}

/// `dive_set` — turns computer use on or off. Off stops what runs.
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its handle by value")]
pub(super) fn dive_set<R: Runtime>(app: AppHandle<R>, on: bool) -> Result<DiveStatus, String> {
    if !available() {
        return Err("computer use is not in this version yet".to_owned());
    }
    save(|s| s.on = Some(on))?;
    let dive = app.state::<Dive>();
    if on {
        #[cfg(all(target_os = "macos", feature = "voice"))]
        super::talk_macos::start(&app);
    } else {
        dive.stop();
        crate::computer::stop_all(&app);
    }
    Ok(status(&dive))
}

/// The planners whose CLI is on this computer. Claude is always offered: without it Kun says so when asked.
fn installed() -> Vec<Planner> {
    use crate::driver::{DriverKind, find_driver, search_dirs};
    let dirs = search_dirs();
    let mut all = vec![Planner::Claude];
    if find_driver(DriverKind::Codex, &dirs).is_some() {
        all.push(Planner::Chatgpt);
    }
    all
}

/// `dive_planner` — who plans from the next request on. The planner waiting ahead is dropped.
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its State by value")]
pub(super) fn dive_planner(dive: State<'_, Dive>, planner: Planner) -> Result<DiveStatus, String> {
    save(|s| s.planner = planner)?;
    dive.drop_spare();
    Ok(status(&dive))
}

/// `dive_forget` — Kun asks again before using this app, or every app when `app` is null.
#[tauri::command]
#[allow(clippy::needless_pass_by_value, reason = "Tauri hands a command its arguments by value")]
pub(super) fn dive_forget(dive: State<'_, Dive>, app: Option<String>) -> DiveStatus {
    dive.board.forget_apps(app.as_deref());
    status(&dive)
}

/// `dive_open` — opens the page of System Settings where the person turns a permission on.
#[tauri::command]
pub(super) fn dive_open(pane: Pane) -> Result<(), String> {
    let anchor = match pane {
        Pane::Accessibility => "Privacy_Accessibility",
        Pane::Screen => "Privacy_ScreenCapture",
        Pane::Input => "Privacy_ListenEvent",
        Pane::Microphone => "Privacy_Microphone",
    };
    if !cfg!(target_os = "macos") {
        return Err("only on a Mac".to_owned());
    }
    let url = format!("x-apple.systempreferences:com.apple.preference.security?{anchor}");
    crate::quiet::hidden(std::process::Command::new("/usr/bin/open")).arg(url).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(test)]
#[path = "settings_test.rs"]
mod tests;
