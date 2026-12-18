//! macOS: the background tier. One app, aimed at an element, a point or the focus, without the pointer or the
//! focus. Accessibility actions come first (press, insert text); synthetic events posted to the app's process
//! (`CGEventPostToPid`) are the fallback and the way for scroll, drag and keys.

use objc2_application_services::AXUIElement;
use objc2_core_foundation::{CFRetained, CFString};

use super::{
    backend::{BResult, BackendError, Button, Element, Target},
    macos_apps, macos_ax as ax, macos_hit as hit,
    macos_input::{self as input, Sink},
    macos_keys::parse_chord,
    scale::Pt,
};

/// Where a background action lands: the element it names (if any) and the point to aim events at.
struct Aim {
    element: Option<CFRetained<AXUIElement>>,
    point: Pt,
}

fn aim(cache: &ax::Cache, window: u64, pid: i32, frame: [f64; 4], target: Target) -> BResult<Aim> {
    Ok(match target {
        Target::Element(i) => {
            let el = cache.get(window, i)?;
            let point = ax::center(ax::frame_of(&el));
            Aim { element: Some(el), point }
        }
        Target::Point(point) => Aim { element: hit::element_at(pid, point), point },
        Target::Focused => {
            let el = ax::focused_of(pid);
            let point = el.as_deref().map_or_else(|| ax::center(frame), |e| ax::center(ax::frame_of(e)));
            Aim { element: el, point }
        }
    })
}

/// One click: an Accessibility press when the element offers it, otherwise mouse events sent to the app.
///
/// # Errors
/// `PermissionDenied`, `AxWindowUnresolvable`, `NotFound` or `Failed`.
pub(super) fn click(cache: &ax::Cache, window: u64, target: Target, button: Button, count: u8) -> BResult<()> {
    let (_, pid, rec) = ax::window_element(window)?;
    let a = aim(cache, window, pid, rec.frame, target)?;
    if let Some(el) = a.element.as_deref().filter(|_| count <= 1) {
        let wanted = if button == Button::Right { "AXShowMenu" } else { "AXPress" };
        if matches!(button, Button::Left | Button::Right) && ax::actions_of(el).iter().any(|n| n == wanted) && ax::perform(el, wanted) {
            return Ok(());
        }
    }
    if matches!(target, Target::Focused) && a.element.is_none() {
        return Err(BackendError::Failed("nothing in this app has the focus to click".to_owned()));
    }
    input::click(Sink::Pid(pid), Some(window), a.point, button, count, 0)
}

/// Inserts text where the aim points: at the caret through `AXSelectedText`, else appended to `AXValue`, else
/// typed as key events sent to the app. Never replaces what is already there.
///
/// # Errors
/// `PermissionDenied`, `SecureInput`, `AxWindowUnresolvable`, `NotFound` or `Failed`.
pub(super) fn type_text(cache: &ax::Cache, window: u64, target: Target, text: &str) -> BResult<()> {
    input::require_trusted()?;
    input::require_not_secure()?;
    let (_, pid, rec) = ax::window_element(window)?;
    let a = aim(cache, window, pid, rec.frame, target)?;
    if let Some(el) = a.element.as_deref() {
        ax::focus(el);
        if insert(el, text) {
            return Ok(());
        }
    }
    input::type_text(Sink::Pid(pid), text)
}

fn insert(el: &AXUIElement, text: &str) -> bool {
    let new = CFString::from_str(text);
    if ax::set(el, "AXSelectedText", &new) {
        return true;
    }
    let Some(old) = ax::text_of(el, "AXValue") else { return false };
    ax::set(el, "AXValue", &CFString::from_str(&format!("{old}{text}")))
}

/// Scroll lines at the aim (`dy > 0` down, `dx > 0` right), sent to the app.
///
/// # Errors
/// `PermissionDenied`, `AxWindowUnresolvable` or `NotFound`.
pub(super) fn scroll(cache: &ax::Cache, window: u64, target: Target, dx: i32, dy: i32) -> BResult<()> {
    let (_, pid, rec) = ax::window_element(window)?;
    let a = aim(cache, window, pid, rec.frame, target)?;
    input::scroll(Sink::Pid(pid), a.point, dx, dy)
}

/// A drag inside a window, sent to the app.
///
/// # Errors
/// `PermissionDenied` or `AxWindowUnresolvable`.
pub(super) fn drag(window: u64, from: Pt, to: Pt) -> BResult<()> {
    let (_, pid, _) = ax::window_element(window)?;
    input::drag(Sink::Pid(pid), Some(window), from, to)
}

/// A key chord sent to an app by id, whatever is in front.
///
/// # Errors
/// `NotFound` for an unknown key or a closed app, `PermissionDenied`, `SecureInput`.
pub(super) fn key(app: &str, chord: &str) -> BResult<()> {
    let parsed = parse_chord(chord)?;
    input::chord(Sink::Pid(macos_apps::pid_of(app)?), parsed, 1)
}

/// The element that has the keyboard focus in an app.
///
/// # Errors
/// `NotFound` when the app is not running, `PermissionDenied` without Accessibility.
pub(super) fn focused(app: &str) -> BResult<Option<Element>> {
    input::require_trusted()?;
    let pid = macos_apps::pid_of(app)?;
    Ok(ax::focused_of(pid).map(|e| super::macos_ax_read::describe(&e, 0)))
}

/// What a target is right now.
///
/// # Errors
/// `PermissionDenied`, or `NotFound` for a closed app or an index that is not listed.
pub(super) fn look(cache: &ax::Cache, app: &str, window: Option<u64>, target: Target) -> BResult<Option<Element>> {
    input::require_trusted()?;
    let found = match target {
        Target::Element(i) => Some(cache.get(window.unwrap_or(0), i)?),
        // The real pointer lands on whatever is on top, which may be another app's window or a system question.
        Target::Point(p) if window.is_none() => hit::top_element_at(macos_apps::pid_of(app)?, p),
        Target::Point(p) => hit::element_at(macos_apps::pid_of(app)?, p),
        Target::Focused => ax::focused_of(macos_apps::pid_of(app)?),
    };
    Ok(found.map(|e| super::macos_ax_read::describe(&e, 0)))
}

/// Brings an app to the front.
///
/// # Errors
/// `NotFound` when it is not running.
pub(super) fn focus_app(app: &str) -> BResult<()> {
    let pid = macos_apps::pid_of(app)?;
    let _ = macos_apps::activate(pid);
    if ax::trusted() {
        ax::raise(pid);
    }
    Ok(())
}

/// A menu item by path.
///
/// # Errors
/// See `macos_ax::press_menu`.
pub(super) fn menu(app: &str, path: &[String]) -> BResult<()> {
    ax::press_menu(macos_apps::pid_of(app)?, path)
}
