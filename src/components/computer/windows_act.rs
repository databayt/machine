//! Windows: the background tier. One app, aimed at an element, a point or the focus, without the pointer or the
//! focus. UI Automation patterns come first (invoke, toggle, select, set value, scroll); window messages posted
//! to the app's own window (`PostMessage`) are the fallback and the way for drag and keys.
//!
//! Honest limit: a posted key carries no keyboard state, so an app that reads modifiers with `GetKeyState`
//! (most shortcuts) does not see `ctrl` held. Plain keys, text and menus work; for a shortcut use the menu.
#![allow(unsafe_code, reason = "Win32 calls through the windows crate; every block is one call with valid arguments")]
#![allow(clippy::cast_possible_truncation, clippy::cast_sign_loss, clippy::cast_possible_wrap, reason = "pixel coordinates and message parameters are small plain numbers")]

use std::{thread::sleep, time::Duration};

use windows::Win32::{
    Foundation::{HWND, LPARAM, POINT, WPARAM},
    Graphics::Gdi::ScreenToClient,
    UI::{
        Input::KeyboardAndMouse::MapVirtualKeyW,
        WindowsAndMessaging::{
            CWP_FLAGS, CWP_SKIPDISABLED, CWP_SKIPINVISIBLE, CWP_SKIPTRANSPARENT, ChildWindowFromPointEx, GUITHREADINFO, GetGUIThreadInfo, PostMessageW, WM_CHAR, WM_KEYDOWN, WM_KEYUP, WM_MOUSEHWHEEL, WM_MOUSEMOVE, WM_MOUSEWHEEL, WM_SYSKEYDOWN, WM_SYSKEYUP,
        },
    },
};

use super::{
    backend::{BResult, BackendError, Button, Element, Target},
    halt,
    scale::Pt,
    windows_apps::{self, windows_of},
    windows_geom::wheel_delta,
    windows_keys::{self as keys, Key, Piece, VK_MENU},
    windows_proc::{hwnd, id_of_pid, owner_of, require_drivable, root_at},
    windows_menu, windows_pat as pat,
    windows_uia::{self as uia, Cache, El},
};

const MK_LBUTTON: usize = 0x0001;
const MK_RBUTTON: usize = 0x0002;
const MK_MBUTTON: usize = 0x0010;

/// Where a background action lands: the element it names (if any) and the screen point to aim messages at.
struct Aim {
    element: Option<El>,
    point: Pt,
}

fn aim(cache: &Cache, window: u64, pid: u32, target: Target) -> BResult<Aim> {
    Ok(match target {
        Target::Element(i) => {
            let el = cache.get(window, i)?;
            let point = uia::center(uia::frame_of(&el));
            Aim { element: Some(el), point }
        }
        Target::Point(point) => Aim { element: uia::at_point(point).filter(|e| uia::pid_of(e) == pid), point },
        Target::Focused => {
            let el = uia::focused().filter(|e| uia::pid_of(e) == pid);
            let point = el.as_ref().map_or_else(|| uia::center(windows_apps::window(window).map_or([0.0; 4], |w| w.rect.frame())), |e| uia::center(uia::frame_of(e)));
            Aim { element: el, point }
        }
    })
}

fn lparam(x: i32, y: i32) -> LPARAM {
    LPARAM((((y as u32 & 0xFFFF) << 16) | (x as u32 & 0xFFFF)) as isize)
}

fn post(h: HWND, msg: u32, w: usize, l: LPARAM) {
    // SAFETY: a plain post to a window handle; a window that is gone just refuses it.
    let _ = unsafe { PostMessageW(Some(h), msg, WPARAM(w), l) };
}

/// The deepest child window at a screen point, and the point in its own client coordinates.
fn deepest(top: HWND, screen: Pt) -> (HWND, POINT) {
    let mut cur = top;
    let at = POINT { x: screen.x.round() as i32, y: screen.y.round() as i32 };
    loop {
        let mut c = at;
        // SAFETY: plain calls on live handles; a failure leaves the point as it was.
        let child = unsafe {
            let _ = ScreenToClient(cur, &raw mut c);
            ChildWindowFromPointEx(cur, c, CWP_FLAGS(CWP_SKIPINVISIBLE.0 | CWP_SKIPDISABLED.0 | CWP_SKIPTRANSPARENT.0))
        };
        if child.0.is_null() || child == cur {
            return (cur, c);
        }
        cur = child;
    }
}

/// The messages of a button: down, up, double click (Windows has them per button).
fn button_messages(b: Button) -> (u32, u32, u32, usize) {
    match b {
        Button::Left => (0x0201, 0x0202, 0x0203, MK_LBUTTON),
        Button::Right => (0x0204, 0x0205, 0x0206, MK_RBUTTON),
        Button::Middle => (0x0207, 0x0208, 0x0209, MK_MBUTTON),
    }
}

fn post_click(window: HWND, at: Pt, button: Button, count: u8) {
    let (h, c) = deepest(window, at);
    let (down, up, dbl, mk) = button_messages(button);
    post(h, WM_MOUSEMOVE, 0, lparam(c.x, c.y));
    for n in 0..count.max(1) {
        post(h, if n == 0 { down } else { dbl }, mk, lparam(c.x, c.y));
        post(h, up, 0, lparam(c.x, c.y));
    }
}

/// One click: a pattern when the element offers it, otherwise mouse messages posted to the app.
///
/// # Errors
/// `PermissionDenied` for an elevated app, `AxWindowUnresolvable`, `NotFound` or `Failed`.
pub(super) fn click(cache: &Cache, window: u64, target: Target, button: Button, count: u8) -> BResult<()> {
    let h = hwnd(window);
    let pid = owner_of(h).0;
    uia::window_root(window)?;
    let a = aim(cache, window, pid, target)?;
    if let Some(el) = a.element.as_ref().filter(|_| count <= 1 && button == Button::Left) && pat::press(el) {
        return Ok(());
    }
    if matches!(target, Target::Focused) && a.element.is_none() {
        return Err(BackendError::Failed("nothing in this app has the focus to click".to_owned()));
    }
    post_click(h, a.point, button, count);
    Ok(())
}

/// The window that has the keyboard focus inside a window's thread, else the window itself.
fn focus_window(top: HWND) -> HWND {
    let (_, tid) = owner_of(top);
    let mut info = GUITHREADINFO { cbSize: u32::try_from(size_of::<GUITHREADINFO>()).unwrap_or(72), ..Default::default() };
    // SAFETY: `info` is a valid, sized out buffer.
    let ok = unsafe { GetGUIThreadInfo(tid, &raw mut info) }.is_ok();
    if ok && !info.hwndFocus.0.is_null() { info.hwndFocus } else { top }
}

fn post_text(to: HWND, text: &str) {
    for piece in keys::pieces(text) {
        match piece {
            Piece::Units(units) => units.iter().for_each(|u| post(to, WM_CHAR, usize::from(*u), LPARAM(1))),
            Piece::Return => post(to, WM_CHAR, 0x0D, LPARAM(1)),
            Piece::Tab => post(to, WM_CHAR, 0x09, LPARAM(1)),
        }
    }
}

/// Inserts text where the aim points: appended through the value pattern, else posted as characters to the
/// window that has the focus. Never replaces what is already there.
///
/// # Errors
/// `PermissionDenied`, `AxWindowUnresolvable`, `NotFound` or `Failed`.
pub(super) fn type_text(cache: &Cache, window: u64, target: Target, text: &str) -> BResult<()> {
    let h = hwnd(window);
    let pid = owner_of(h).0;
    uia::window_root(window)?;
    let a = aim(cache, window, pid, target)?;
    if let Some(el) = a.element.as_ref() {
        uia::focus(el);
        if pat::append_value(el, text) {
            return Ok(());
        }
        let own = uia::native_window(el);
        if own != 0 {
            post_text(hwnd(own), text);
            return Ok(());
        }
    }
    post_text(focus_window(h), text);
    Ok(())
}

/// Scroll lines at the aim (`dy > 0` down, `dx > 0` right): the element's scroll pattern, else wheel messages.
///
/// # Errors
/// `PermissionDenied`, `AxWindowUnresolvable` or `NotFound`.
pub(super) fn scroll(cache: &Cache, window: u64, target: Target, dx: i32, dy: i32) -> BResult<()> {
    let h = hwnd(window);
    let pid = owner_of(h).0;
    uia::window_root(window)?;
    let a = aim(cache, window, pid, target)?;
    if a.element.as_ref().is_some_and(|el| pat::scroll(el, dx, dy)) {
        return Ok(());
    }
    let (to, _) = deepest(h, a.point);
    let screen = lparam(a.point.x.round() as i32, a.point.y.round() as i32);
    if dy != 0 {
        post(to, WM_MOUSEWHEEL, ((wheel_delta(dy, true) as u32 & 0xFFFF) << 16) as usize, screen);
    }
    if dx != 0 {
        post(to, WM_MOUSEHWHEEL, ((wheel_delta(dx, false) as u32 & 0xFFFF) << 16) as usize, screen);
    }
    Ok(())
}

/// A drag inside a window, as posted mouse messages.
///
/// # Errors
/// `PermissionDenied` or `AxWindowUnresolvable`.
pub(super) fn drag(window: u64, from: Pt, to: Pt) -> BResult<()> {
    let h = hwnd(window);
    uia::window_root(window)?;
    let (target, start) = deepest(h, from);
    let (_, end) = deepest(h, to);
    post(target, 0x0201, MK_LBUTTON, lparam(start.x, start.y));
    for i in (1..=10).take_while(|_| !halt::stopped()) {
        let k = f64::from(i) / 10.0;
        let (x, y) = (f64::from(start.x) + f64::from(end.x - start.x) * k, f64::from(start.y) + f64::from(end.y - start.y) * k);
        post(target, WM_MOUSEMOVE, MK_LBUTTON, lparam(x.round() as i32, y.round() as i32));
        sleep(Duration::from_millis(8));
    }
    // Stopped half way: let go where it began.
    let end = if halt::stopped() { start } else { end };
    post(target, 0x0202, 0, lparam(end.x, end.y));
    Ok(())
}

fn key_lparam(vk: u16, up: bool, alt: bool) -> LPARAM {
    // SAFETY: a plain table lookup.
    let scan = unsafe { MapVirtualKeyW(u32::from(vk), windows::Win32::UI::Input::KeyboardAndMouse::MAPVK_VK_TO_VSC) };
    let mut l: u32 = 1 | (scan << 16);
    if keys::is_extended(vk) {
        l |= 1 << 24;
    }
    if alt {
        l |= 1 << 29;
    }
    if up {
        l |= (1 << 30) | (1 << 31);
    }
    LPARAM(l as isize)
}

/// A key chord posted to an app's focused window, whatever is in front.
///
/// # Errors
/// `NotFound` for an unknown key or an app with no window, `PermissionDenied` for an elevated app.
pub(super) fn key(app: &str, chord: &str) -> BResult<()> {
    let parsed = keys::parse_chord(chord)?;
    let win = windows_of(app).into_iter().next().ok_or_else(|| BackendError::NotFound(format!("{app} has no window to send the key to")))?;
    require_drivable(win.pid)?;
    let to = focus_window(hwnd(win.id));
    let alt = parsed.mods.contains(&VK_MENU);
    let (down, up) = if alt { (WM_SYSKEYDOWN, WM_SYSKEYUP) } else { (WM_KEYDOWN, WM_KEYUP) };
    for m in &parsed.mods {
        post(to, down, usize::from(*m), key_lparam(*m, false, alt));
    }
    match parsed.key {
        Key::Vk(vk) => {
            post(to, down, usize::from(vk), key_lparam(vk, false, alt));
            if vk == keys::VK_RETURN {
                post(to, WM_CHAR, 0x0D, LPARAM(1));
            }
            post(to, up, usize::from(vk), key_lparam(vk, true, alt));
        }
        Key::Char(c) => post_text(to, &c.to_string()),
    }
    for m in parsed.mods.iter().rev() {
        post(to, up, usize::from(*m), key_lparam(*m, true, alt));
    }
    Ok(())
}

/// The element that has the keyboard focus in an app.
///
/// # Errors
/// `NotFound` when the app is not running.
pub(super) fn focused(app: &str) -> BResult<Option<Element>> {
    if windows_of(app).is_empty() {
        return Err(BackendError::NotFound(format!("{app} is not running")));
    }
    Ok(uia::focused().filter(|e| id_of_pid(uia::pid_of(e)) == app).map(|e| uia::describe(&e, 0)))
}

/// What a target is right now. A point is a hit test on the screen, so a window in front of the app answers for itself.
///
/// # Errors
/// `NotFound` when the app is not running or the index is not listed.
pub(super) fn look(cache: &Cache, app: &str, window: Option<u64>, target: Target) -> BResult<Option<Element>> {
    match target {
        Target::Element(i) => Ok(Some(uia::describe(&cache.get(window.unwrap_or(0), i)?, 0))),
        // The hit test reads the top of the screen. A posted click goes to its own window, also a covered one, and the
        // real pointer presses what is on top: when the two differ nobody knows what is there.
        Target::Point(p) => {
            let top = root_at(p);
            let right = window.map_or_else(|| windows_of(app).iter().any(|w| w.id == top), |w| w == top);
            Ok(uia::at_point(p).filter(|_| right).map(|e| uia::describe(&e, 0)))
        }
        Target::Focused => focused(app),
    }
}

/// A menu item by path.
///
/// # Errors
/// See `windows_menu::press_menu`.
pub(super) fn menu(app: &str, path: &[String]) -> BResult<()> {
    let win = windows_of(app).into_iter().next().ok_or_else(|| BackendError::NotFound(format!("{app} has no window with a menu")))?;
    windows_menu::press_menu(win.id, win.pid, path)
}
