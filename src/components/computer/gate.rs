//! The rules. Pure functions over a `Session`: what one run (one token) has been allowed, and whether a call
//! may go on. Nothing here talks to the OS or to the request's own claims; the executor feeds it what the
//! backend reports.

use std::collections::HashMap;

use super::{
    backend::{AppInfo, Element},
    halt::Halt,
    protocol::{ErrorCode, Fail},
    scale::{Geometry, Pt},
    tools::Tier,
};

/// What one run has been allowed, and what it last saw.
#[derive(Debug, Clone, Default)]
#[allow(clippy::struct_excessive_bools, reason = "four independent grants")]
pub(super) struct Session {
    /// The agent's name (`claude`, `opencode`, ...): who will see the screen. From the app's own record.
    pub(super) provider: String,
    pub(super) apps: Vec<AppInfo>,
    pub(super) clipboard_read: bool,
    pub(super) clipboard_write: bool,
    pub(super) system_combos: bool,
    pub(super) full_control: bool,
    /// The display the full-screen tools look at.
    pub(super) display: u32,
    /// The latest full-screen picture: the next click is in its pixels.
    pub(super) shot: Option<Geometry>,
    /// The latest picture of each window, for the app tools' coordinates.
    pub(super) window_shots: HashMap<u64, Geometry>,
    /// The latest accessibility snapshot of each window: an `element_index` must be in it.
    pub(super) snapshots: HashMap<u64, Vec<Element>>,
    /// Where each window stood when its snapshot was taken: the frames in it are from then.
    pub(super) snapped_at: HashMap<u64, Pt>,
    /// Raised by Stop, for good: this run does nothing more.
    pub(super) halt: Halt,
    /// `left_mouse_down` without its `left_mouse_up`: let go when the run stops or ends.
    pub(super) button_down: bool,
    /// The last action and how many times in a row it came.
    last: Option<(String, u8)>,
}

impl Session {
    #[must_use]
    pub(super) fn granted(&self, app_id: &str) -> bool {
        self.apps.iter().any(|a| a.id == app_id && !a.is_self)
    }

    /// Counts an action that came again, and forgets the last one when another comes between (`None`: not counted).
    pub(super) fn count(&mut self, action: Option<String>) -> u8 {
        let times = match (&self.last, &action) {
            (Some((last, n)), Some(now)) if last == now => n.saturating_add(1),
            _ => 1,
        };
        self.last = action.map(|a| (a, times));
        times
    }

    /// Adds the apps to the grant (the same app twice counts once).
    pub(super) fn grant(&mut self, apps: &[AppInfo]) {
        for a in apps {
            if !self.apps.iter().any(|x| x.id == a.id) {
                self.apps.push(a.clone());
            }
        }
    }
}

/// Whether a tool of this tier may run for this session at all.
///
/// # Errors
/// `not_granted` before the first grant (only `request_access` is open), `full_control_required` for the
/// whole-screen tools without full control.
pub(super) fn check_tier(session: &Session, tool: &str, tier: Tier) -> Result<(), Fail> {
    if tool == "request_access" {
        return Ok(());
    }
    if session.apps.is_empty() {
        return Err(Fail::new(ErrorCode::NotGranted, "nothing is allowed yet: call request_access first, naming the apps you need"));
    }
    if tier == Tier::Full && !session.full_control {
        return Err(Fail::new(ErrorCode::FullControlRequired, "this tool uses the whole screen: call request_full_control first (the app_* tools do not need it)"));
    }
    Ok(())
}

/// The app in front must be one the person allowed. Called before every input action, inside a batch too.
///
/// # Errors
/// `frontmost_not_granted`.
pub(super) fn check_frontmost(session: &Session, front: Option<&AppInfo>) -> Result<(), Fail> {
    match front {
        Some(a) if session.granted(&a.id) => Ok(()),
        Some(a) if a.is_self => Err(Fail::new(ErrorCode::FrontmostNotGranted, "Kun itself is in front, and Kun's own windows are never controlled; bring an allowed app to the front")),
        Some(a) => Err(Fail::new(ErrorCode::FrontmostNotGranted, format!("{} is in front and has not been allowed; use app_focus or open_application on an allowed app, or request_access for it", a.name))),
        None => Err(Fail::new(ErrorCode::FrontmostNotGranted, "no app is in front")),
    }
}

/// The app is one the person allowed.
///
/// # Errors
/// `not_granted`.
pub(super) fn check_app(session: &Session, app: &AppInfo) -> Result<(), Fail> {
    if session.granted(&app.id) {
        Ok(())
    } else {
        Err(Fail::new(ErrorCode::NotGranted, format!("{} has not been allowed: call request_access for it", app.name)))
    }
}

/// The element must be in the window's last snapshot (taken by `app_screenshot` or `app_ax_find`).
///
/// # Errors
/// `bad_args` when there is no snapshot or no such index.
pub(super) fn check_element(session: &Session, window: u64, index: u32) -> Result<&Element, Fail> {
    let snap = session.snapshots.get(&window).ok_or_else(|| Fail::bad("no element list for this window yet: call app_screenshot or app_ax_find first"))?;
    snap.iter().find(|e| e.index == index).ok_or_else(|| Fail::bad(format!("element [{index}] is not in the latest list for this window; look again with app_screenshot or app_ax_find")))
}

/// Typing into a password field is refused.
///
/// # Errors
/// `password_field`.
pub(super) fn check_not_password(element: Option<&Element>) -> Result<(), Fail> {
    match element {
        Some(e) if e.is_password => Err(Fail::new(ErrorCode::PasswordField, "that is a password field; Kun does not type into password fields")),
        _ => Ok(()),
    }
}

pub(super) fn norm(part: &str) -> String {
    let p = part.trim().to_lowercase();
    match p.as_str() {
        "command" | "cmd" | "⌘" => "cmd",
        "option" | "opt" | "alt" | "⌥" => "alt",
        "control" | "ctrl" | "⌃" => "ctrl",
        "escape" | "esc" => "esc",
        "delete" | "del" => "del",
        "windows" | "win" | "super" | "meta" => "super",
        other => return other.to_owned(),
    }
    .to_owned()
}

/// Whether one chord (`cmd+q`, `Alt+F4`) is a system shortcut: quit, switch app, lock, task manager, or the
/// super key by itself or in any combination.
#[must_use]
pub(super) fn is_system_combo(chord: &str) -> bool {
    const BLOCKED: [&[&str]; 7] =
        [&["cmd", "q"], &["cmd", "tab"], &["alt", "cmd", "esc"], &["ctrl", "cmd", "q"], &["alt", "f4"], &["alt", "tab"], &["alt", "ctrl", "del"]];
    let mut parts: Vec<String> = chord.split('+').map(norm).filter(|p| !p.is_empty()).collect();
    parts.sort();
    parts.dedup();
    if parts.iter().any(|p| p == "super") {
        return true;
    }
    BLOCKED.iter().any(|b| {
        let mut want: Vec<&str> = b.to_vec();
        want.sort_unstable();
        want.len() == parts.len() && want.iter().zip(&parts).all(|(a, b)| a == b)
    })
}

/// A key argument is one or more chords separated by spaces; none may be a system combo unless allowed.
///
/// # Errors
/// `system_combo_blocked`.
pub(super) fn check_combos(session: &Session, keys: &str) -> Result<(), Fail> {
    if session.system_combos {
        return Ok(());
    }
    match keys.split_whitespace().find(|c| is_system_combo(c)) {
        Some(c) => Err(Fail::new(ErrorCode::SystemComboBlocked, format!("{c} is a system shortcut; ask for it with request_access(systemKeyCombos: true) if you really need it"))),
        None => Ok(()),
    }
}
