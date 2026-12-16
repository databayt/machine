//! Windows: the real pointer and keyboard through `SendInput`. Mouse positions are absolute on the virtual
//! desktop (0..=65535 over every monitor together), the thread is per-monitor DPI aware so a point means a
//! physical pixel, and text goes in as Unicode events so any language arrives as written.
//!
//! `SendInput` cannot reach an app that runs elevated when Kun does not (UIPI): the app in front is checked
//! first and the refusal says why, instead of events that vanish.
#![allow(unsafe_code, reason = "Win32 calls through the windows crate; every block is one call with valid arguments")]
#![allow(clippy::cast_possible_truncation, clippy::cast_sign_loss, clippy::cast_possible_wrap, reason = "pixel coordinates and event fields are small plain numbers")]

use std::time::Duration;

use windows::Win32::{
    Foundation::POINT,
    UI::{
        Input::KeyboardAndMouse::{
            INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, MOUSE_EVENT_FLAGS, MOUSEEVENTF_ABSOLUTE, MOUSEEVENTF_HWHEEL, MOUSEEVENTF_LEFTDOWN,
            MOUSEEVENTF_LEFTUP, MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP, MOUSEEVENTF_MOVE, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP, MOUSEEVENTF_VIRTUALDESK, MOUSEEVENTF_WHEEL, MOUSEINPUT, SendInput, VIRTUAL_KEY, VK_RETURN, VK_TAB, VkKeyScanW,
        },
        WindowsAndMessaging::{GetCursorPos, GetForegroundWindow, GetSystemMetrics, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN},
    },
};

use super::{
    backend::{BResult, BackendError, Button},
    config::OWN_EVENT,
    halt::{self, pause},
    scale::Pt,
    windows_geom::{PxRect, normalize, wheel_delta},
    windows_keys::{self as keys, Chord, Key, Piece, Stroke},
    windows_proc::{owner_of, require_drivable},
};

/// The pause between a button going down and coming up, and between steps of a drag.
const TAP: Duration = Duration::from_millis(25);
const DRAG_STEPS: i32 = 14;

/// The virtual desktop: every monitor together, in physical pixels.
#[must_use]
pub(super) fn desktop() -> PxRect {
    // SAFETY: plain metric queries.
    unsafe { PxRect::new(GetSystemMetrics(SM_XVIRTUALSCREEN), GetSystemMetrics(SM_YVIRTUALSCREEN), GetSystemMetrics(SM_CXVIRTUALSCREEN), GetSystemMetrics(SM_CYVIRTUALSCREEN)) }
}

fn send(inputs: &[INPUT]) -> BResult<()> {
    if inputs.is_empty() {
        return Ok(());
    }
    // SAFETY: `inputs` is a valid slice of `INPUT` and the size is that of one element.
    let sent = unsafe { SendInput(inputs, i32::try_from(size_of::<INPUT>()).unwrap_or(40)) };
    if sent as usize == inputs.len() { Ok(()) } else { Err(BackendError::Failed("Windows dropped the input (another app may be blocking it, or the screen is locked)".to_owned())) }
}

/// The app in front must be one Kun is allowed to drive.
fn require_front_drivable() -> BResult<()> {
    // SAFETY: a plain query.
    let h = unsafe { GetForegroundWindow() };
    let (pid, _) = owner_of(h);
    if pid == 0 { Ok(()) } else { require_drivable(pid) }
}

fn mouse(flags: MOUSE_EVENT_FLAGS, dx: i32, dy: i32, data: i32) -> INPUT {
    INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx, dy, mouseData: data as u32, dwFlags: flags, time: 0, dwExtraInfo: OWN_EVENT as usize } } }
}

fn key_event(vk: u16, scan: u16, flags: KEYBD_EVENT_FLAGS) -> INPUT {
    INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(vk), wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: OWN_EVENT as usize } } }
}

fn move_event(p: Pt) -> INPUT {
    let (x, y) = normalize((p.x.round() as i32, p.y.round() as i32), desktop());
    mouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, x, y, 0)
}

/// Where the pointer is, in physical pixels of the virtual desktop.
///
/// # Errors
/// `Failed` when the system gives no position (a locked desktop).
pub(super) fn pointer_position() -> BResult<Pt> {
    let mut p = POINT::default();
    // SAFETY: `p` is a valid out buffer.
    unsafe { GetCursorPos(&raw mut p) }.map_err(|_| BackendError::Failed("the pointer position is not available (the desktop may be locked)".to_owned()))?;
    Ok(Pt { x: f64::from(p.x), y: f64::from(p.y) })
}

/// Moves the real pointer.
///
/// # Errors
/// `PermissionDenied` for an elevated app in front, `Failed` when the input is dropped.
pub(super) fn pointer_move(to: Pt) -> BResult<()> {
    require_front_drivable()?;
    send(&[move_event(to)])
}

fn button_flags(b: Button, down: bool) -> MOUSE_EVENT_FLAGS {
    match (b, down) {
        (Button::Left, true) => MOUSEEVENTF_LEFTDOWN,
        (Button::Left, false) => MOUSEEVENTF_LEFTUP,
        (Button::Right, true) => MOUSEEVENTF_RIGHTDOWN,
        (Button::Right, false) => MOUSEEVENTF_RIGHTUP,
        (Button::Middle, true) => MOUSEEVENTF_MIDDLEDOWN,
        (Button::Middle, false) => MOUSEEVENTF_MIDDLEUP,
    }
}

/// A button down or up where the pointer is.
///
/// # Errors
/// As [`pointer_move`].
pub(super) fn pointer_button(button: Button, down: bool) -> BResult<()> {
    require_front_drivable()?;
    send(&[mouse(button_flags(button, down), 0, 0, 0)])
}

fn modifiers_down(mods: &[u16], down: bool) -> Vec<INPUT> {
    mods.iter().flat_map(|m| stroke_input(Stroke { key: Key::Vk(*m), down }, false)).collect()
}

/// `count` clicks at `at` holding the named modifiers.
///
/// # Errors
/// `NotFound` for a bad modifier name, else as [`pointer_move`].
pub(super) fn click(at: Pt, button: Button, count: u8, modifiers: &[String]) -> BResult<()> {
    let mods = keys::parse_modifiers(modifiers)?;
    require_front_drivable()?;
    send(&[move_event(at)])?;
    pause(TAP);
    send(&modifiers_down(&mods, true))?;
    for _ in 0..count.max(1) {
        send(&[mouse(button_flags(button, true), 0, 0, 0)])?;
        pause(TAP);
        send(&[mouse(button_flags(button, false), 0, 0, 0)])?;
        pause(TAP);
    }
    let rev: Vec<u16> = mods.iter().rev().copied().collect();
    send(&modifiers_down(&rev, false))
}

/// Press at `from`, move in steps to `to`, release.
///
/// # Errors
/// As [`pointer_move`].
pub(super) fn drag(from: Pt, to: Pt) -> BResult<()> {
    require_front_drivable()?;
    send(&[move_event(from)])?;
    pause(TAP);
    send(&[mouse(MOUSEEVENTF_LEFTDOWN, 0, 0, 0)])?;
    for i in (1..=DRAG_STEPS).take_while(|_| !halt::stopped()) {
        let k = f64::from(i) / f64::from(DRAG_STEPS);
        send(&[move_event(Pt { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k })])?;
        pause(Duration::from_millis(12));
    }
    // Stopped half way: put it back where it was, not where it was going.
    if halt::stopped() {
        send(&[move_event(from)])?;
    }
    pause(TAP);
    send(&[mouse(MOUSEEVENTF_LEFTUP, 0, 0, 0)])
}

/// Scroll lines at `at` (`dy > 0` down, `dx > 0` right).
///
/// # Errors
/// As [`pointer_move`].
pub(super) fn scroll(at: Pt, dx: i32, dy: i32) -> BResult<()> {
    require_front_drivable()?;
    send(&[move_event(at)])?;
    if dy != 0 {
        send(&[mouse(MOUSEEVENTF_WHEEL, 0, 0, wheel_delta(dy, true))])?;
    }
    if dx != 0 {
        send(&[mouse(MOUSEEVENTF_HWHEEL, 0, 0, wheel_delta(dx, false))])?;
    }
    Ok(())
}

fn unicode_events(unit: u16, down: bool) -> INPUT {
    key_event(0, unit, if down { KEYEVENTF_UNICODE } else { KEYEVENTF_UNICODE | KEYEVENTF_KEYUP })
}

/// A stroke as events. A character with a modifier held is the key the live layout puts it on.
fn stroke_input(s: Stroke, layout_char: bool) -> Vec<INPUT> {
    let up = if s.down { KEYBD_EVENT_FLAGS(0) } else { KEYEVENTF_KEYUP };
    match s.key {
        Key::Vk(vk) => vec![key_event(vk, 0, if keys::is_extended(vk) { up | KEYEVENTF_EXTENDEDKEY } else { up })],
        Key::Char(c) => {
            let mut buf = [0_u16; 2];
            let units = c.encode_utf16(&mut buf);
            // SAFETY: a plain query of the active layout.
            let scan = if layout_char && units.len() == 1 { unsafe { VkKeyScanW(units[0]) } } else { -1 };
            if scan == -1 {
                units.iter().map(|u| unicode_events(*u, s.down)).collect()
            } else {
                vec![key_event((scan & 0xFF) as u16, 0, up)]
            }
        }
    }
}

fn chord_events(c: &Chord) -> Vec<INPUT> {
    let layout = !c.mods.is_empty();
    keys::press(c).into_iter().flat_map(|s| stroke_input(s, layout)).collect()
}

/// A chord pressed and released `repeat` times.
///
/// # Errors
/// `PermissionDenied` for an elevated app in front, `NotFound` for an unknown key.
pub(super) fn chord(chord: &str, repeat: u32) -> BResult<()> {
    let c = keys::parse_chord(chord)?;
    require_front_drivable()?;
    for _ in 0..repeat.max(1) {
        if halt::stopped() {
            return Err(BackendError::Stopped);
        }
        send(&chord_events(&c))?;
        pause(Duration::from_millis(8));
    }
    Ok(())
}

/// A chord held down for `millis`, then released.
///
/// # Errors
/// As [`chord`].
pub(super) fn hold(chord: &str, millis: u64) -> BResult<()> {
    let c = keys::parse_chord(chord)?;
    require_front_drivable()?;
    let layout = !c.mods.is_empty();
    let downs: Vec<Stroke> = c.mods.iter().map(|m| Stroke { key: Key::Vk(*m), down: true }).chain(std::iter::once(Stroke { key: c.key, down: true })).collect();
    let ups: Vec<Stroke> = std::iter::once(Stroke { key: c.key, down: false }).chain(c.mods.iter().rev().map(|m| Stroke { key: Key::Vk(*m), down: false })).collect();
    send(&downs.into_iter().flat_map(|s| stroke_input(s, layout)).collect::<Vec<_>>())?;
    pause(Duration::from_millis(millis));
    send(&ups.into_iter().flat_map(|s| stroke_input(s, layout)).collect::<Vec<_>>())
}

/// Types text as Unicode events; line breaks and tabs press Return and Tab.
///
/// # Errors
/// As [`chord`].
pub(super) fn type_text(text: &str) -> BResult<()> {
    require_front_drivable()?;
    for piece in keys::pieces(text) {
        if halt::stopped() {
            return Err(BackendError::Stopped);
        }
        let events: Vec<INPUT> = match piece {
            Piece::Units(units) => units.iter().flat_map(|u| [unicode_events(*u, true), unicode_events(*u, false)]).collect(),
            Piece::Return => vec![key_event(VK_RETURN.0, 0, KEYBD_EVENT_FLAGS(0)), key_event(VK_RETURN.0, 0, KEYEVENTF_KEYUP)],
            Piece::Tab => vec![key_event(VK_TAB.0, 0, KEYBD_EVENT_FLAGS(0)), key_event(VK_TAB.0, 0, KEYEVENTF_KEYUP)],
        };
        send(&events)?;
        pause(Duration::from_millis(4));
    }
    Ok(())
}
