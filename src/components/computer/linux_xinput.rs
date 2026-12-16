//! Linux, X11: the real pointer and keyboard through the `XTest` extension, and keys and wheel turns sent to one
//! window with `SendEvent` for the background tier. A character the layout has no key for is typed by borrowing
//! a spare key code for a moment, as the usual X tools do.
//!
//! Honest limit of the background tier: `SendEvent` events are flagged as synthetic, and some toolkits and
//! apps ignore them. Accessibility actions (`linux_atspi`) are the reliable background route; these are the
//! fallback for plain keys and the wheel.

use std::time::Duration;

use x11rb::{
    connection::Connection,
    protocol::{
        xproto::{BUTTON_PRESS_EVENT, BUTTON_RELEASE_EVENT, ButtonPressEvent, ConnectionExt as _, EventMask, KEY_PRESS_EVENT, KEY_RELEASE_EVENT, KeyButMask, KeyPressEvent, MOTION_NOTIFY_EVENT},
        xtest::ConnectionExt as _,
    },
};

use super::{
    backend::{BResult, BackendError, Button},
    halt::{self, pause},
    linux_keys::{self as keys, Chord, Piece, XK_RETURN, XK_SHIFT_L, XK_TAB, find_key, spare_key, state_of, wheel_buttons},
    linux_x11::X11,
    scale::Pt,
};

const TAP: Duration = Duration::from_millis(20);
const DRAG_STEPS: i32 = 14;

fn failed(e: impl std::fmt::Display) -> BackendError {
    BackendError::Failed(format!("the X server refused the input: {e}"))
}

/// The keyboard layout: `per` keysyms for each key code from `first`.
struct Keymap {
    first: u8,
    per: usize,
    table: Vec<u32>,
}

fn keymap(x: &X11) -> BResult<Keymap> {
    let setup = x.conn.setup();
    let (first, last) = (setup.min_keycode, setup.max_keycode);
    let r = x.conn.get_keyboard_mapping(first, last - first + 1).map_err(failed)?.reply().map_err(failed)?;
    Ok(Keymap { first, per: usize::from(r.keysyms_per_keycode), table: r.keysyms })
}

/// A key the layout has: its code, and whether it needs Shift; or one borrowed for the moment.
struct Resolved {
    code: u8,
    shift: bool,
    borrowed: bool,
}

fn sync(x: &X11) -> BResult<()> {
    x.conn.flush().map_err(failed)?;
    x.conn.get_input_focus().map_err(failed)?.reply().map_err(failed)?;
    Ok(())
}

fn bind(x: &X11, code: u8, sym: u32) -> BResult<()> {
    x.conn.change_keyboard_mapping(1, code, 1, &[sym]).map_err(failed)?;
    sync(x)?;
    pause(Duration::from_millis(15));
    Ok(())
}

fn resolve(x: &X11, km: &Keymap, sym: u32) -> BResult<Resolved> {
    if let Some((code, shift)) = find_key(&km.table, km.per, km.first, sym) {
        return Ok(Resolved { code, shift, borrowed: false });
    }
    let code = spare_key(&km.table, km.per, km.first).ok_or_else(|| BackendError::Failed("this keyboard layout has no free key to type that character with".to_owned()))?;
    bind(x, code, sym)?;
    Ok(Resolved { code, shift: false, borrowed: true })
}

fn modifier_code(x: &X11, km: &Keymap, sym: u32) -> BResult<u8> {
    Ok(resolve(x, km, sym)?.code)
}

fn fake(x: &X11, kind: u8, detail: u8, at: Option<Pt>) -> BResult<()> {
    let (px, py) = at.map_or((0, 0), |p| (clamp16(p.x), clamp16(p.y)));
    x.conn.xtest_fake_input(kind, detail, 0, if at.is_some() { x.root } else { 0 }, px, py, 0).map_err(failed)?;
    Ok(())
}

#[allow(clippy::cast_possible_truncation, reason = "a screen coordinate clamped to the range of an i16 first")]
fn clamp16(v: f64) -> i16 {
    v.round().clamp(f64::from(i16::MIN), f64::from(i16::MAX)) as i16
}

/// Where the pointer is.
///
/// # Errors
/// `Failed` when the server does not answer.
pub(super) fn pointer_position(x: &X11) -> BResult<Pt> {
    let r = x.conn.query_pointer(x.root).map_err(failed)?.reply().map_err(failed)?;
    Ok(Pt { x: f64::from(r.root_x), y: f64::from(r.root_y) })
}

/// Moves the real pointer (absolute, on the root window).
///
/// # Errors
/// `Failed` when the server refuses.
pub(super) fn pointer_move(x: &X11, to: Pt) -> BResult<()> {
    fake(x, MOTION_NOTIFY_EVENT, 0, Some(to))?;
    sync(x)
}

fn number(b: Button) -> u8 {
    match b {
        Button::Left => 1,
        Button::Middle => 2,
        Button::Right => 3,
    }
}

/// A button down or up where the pointer is.
///
/// # Errors
/// `Failed` when the server refuses.
pub(super) fn pointer_button(x: &X11, button: Button, down: bool) -> BResult<()> {
    fake(x, if down { BUTTON_PRESS_EVENT } else { BUTTON_RELEASE_EVENT }, number(button), None)?;
    sync(x)
}

/// `count` clicks at `at`, holding the named modifiers.
///
/// # Errors
/// `NotFound` for a bad modifier name, `Failed` when the server refuses.
pub(super) fn click(x: &X11, at: Pt, button: Button, count: u8, modifiers: &[String]) -> BResult<()> {
    let mods = keys::parse_modifiers(modifiers)?;
    let km = keymap(x)?;
    let codes: Vec<u8> = mods.iter().map(|m| modifier_code(x, &km, *m)).collect::<BResult<_>>()?;
    pointer_move(x, at)?;
    for c in &codes {
        fake(x, KEY_PRESS_EVENT, *c, None)?;
    }
    for _ in 0..count.max(1) {
        pointer_button(x, button, true)?;
        pause(TAP);
        pointer_button(x, button, false)?;
        pause(TAP);
    }
    for c in codes.iter().rev() {
        fake(x, KEY_RELEASE_EVENT, *c, None)?;
    }
    sync(x)
}

/// Press at `from`, move in steps to `to`, release.
///
/// # Errors
/// `Failed` when the server refuses.
pub(super) fn drag(x: &X11, from: Pt, to: Pt) -> BResult<()> {
    pointer_move(x, from)?;
    pointer_button(x, Button::Left, true)?;
    for i in (1..=DRAG_STEPS).take_while(|_| !halt::stopped()) {
        let k = f64::from(i) / f64::from(DRAG_STEPS);
        pointer_move(x, Pt { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k })?;
        pause(Duration::from_millis(12));
    }
    // Stopped half way: put it back where it was, not where it was going.
    if halt::stopped() {
        pointer_move(x, from)?;
    }
    pointer_button(x, Button::Left, false)
}

/// Scroll lines at `at`.
///
/// # Errors
/// `Failed` when the server refuses.
pub(super) fn scroll(x: &X11, at: Pt, dx: i32, dy: i32) -> BResult<()> {
    pointer_move(x, at)?;
    for b in wheel_buttons(dx, dy) {
        fake(x, BUTTON_PRESS_EVENT, b, None)?;
        fake(x, BUTTON_RELEASE_EVENT, b, None)?;
    }
    sync(x)
}

fn press_chord(x: &X11, c: &Chord, hold_ms: u64) -> BResult<()> {
    let km = keymap(x)?;
    let mods: Vec<u8> = c.mods.iter().map(|m| modifier_code(x, &km, *m)).collect::<BResult<_>>()?;
    let key = resolve(x, &km, c.key)?;
    let shift = if key.shift && !c.mods.contains(&XK_SHIFT_L) { Some(modifier_code(x, &km, XK_SHIFT_L)?) } else { None };
    for code in mods.iter().chain(shift.iter()) {
        fake(x, KEY_PRESS_EVENT, *code, None)?;
    }
    fake(x, KEY_PRESS_EVENT, key.code, None)?;
    sync(x)?;
    pause(Duration::from_millis(hold_ms));
    fake(x, KEY_RELEASE_EVENT, key.code, None)?;
    for code in shift.iter().chain(mods.iter().rev()) {
        fake(x, KEY_RELEASE_EVENT, *code, None)?;
    }
    sync(x)?;
    if key.borrowed {
        bind(x, key.code, 0)?;
    }
    Ok(())
}

/// A chord pressed and released `repeat` times.
///
/// # Errors
/// `NotFound` for an unknown key, `Failed` when the server refuses.
pub(super) fn chord(x: &X11, chord: &str, repeat: u32) -> BResult<()> {
    let c = keys::parse_chord(chord)?;
    for _ in 0..repeat.max(1) {
        if halt::stopped() {
            return Err(BackendError::Stopped);
        }
        press_chord(x, &c, 8)?;
    }
    Ok(())
}

/// A chord held down for `millis`, then released.
///
/// # Errors
/// As [`chord`].
pub(super) fn hold(x: &X11, chord: &str, millis: u64) -> BResult<()> {
    press_chord(x, &keys::parse_chord(chord)?, millis)
}

/// Types text by keysym; line breaks and tabs press Return and Tab.
///
/// # Errors
/// `Failed` when the server refuses or the layout has no free key for a character.
pub(super) fn type_text(x: &X11, text: &str) -> BResult<()> {
    for piece in keys::pieces(text) {
        if halt::stopped() {
            return Err(BackendError::Stopped);
        }
        let sym = match piece {
            Piece::Sym(s) => s,
            Piece::Return => XK_RETURN,
            Piece::Tab => XK_TAB,
        };
        press_chord(x, &Chord { mods: Vec::new(), key: sym }, 2)?;
    }
    Ok(())
}

/// A chord sent to one window with `SendEvent`: no pointer, no focus change.
///
/// # Errors
/// `NotFound` for an unknown key, `Failed` when the server refuses.
pub(super) fn send_chord(x: &X11, window: u32, chord: &str) -> BResult<()> {
    let c = keys::parse_chord(chord)?;
    let km = keymap(x)?;
    let key = resolve(x, &km, c.key)?;
    let state = KeyButMask::from(state_of(&c.mods, key.shift));
    let event = |kind: u8| KeyPressEvent { response_type: kind, detail: key.code, sequence: 0, time: 0, root: x.root, event: window, child: 0, root_x: 0, root_y: 0, event_x: 0, event_y: 0, state, same_screen: true };
    x.conn.send_event(true, window, EventMask::KEY_PRESS, event(KEY_PRESS_EVENT)).map_err(failed)?;
    x.conn.send_event(true, window, EventMask::KEY_RELEASE, event(KEY_RELEASE_EVENT)).map_err(failed)?;
    sync(x)?;
    if key.borrowed {
        bind(x, key.code, 0)?;
    }
    Ok(())
}

/// Wheel turns sent to one window at a point (screen coordinates) with `SendEvent`.
///
/// # Errors
/// `Failed` when the server refuses.
pub(super) fn send_wheel(x: &X11, window: u32, at: Pt, origin: Pt, dx: i32, dy: i32) -> BResult<()> {
    let (rx, ry) = (clamp16(at.x), clamp16(at.y));
    let (ex, ey) = (clamp16(at.x - origin.x), clamp16(at.y - origin.y));
    for b in wheel_buttons(dx, dy) {
        for (kind, mask) in [(BUTTON_PRESS_EVENT, EventMask::BUTTON_PRESS), (BUTTON_RELEASE_EVENT, EventMask::BUTTON_RELEASE)] {
            let e = ButtonPressEvent { response_type: kind, detail: b, sequence: 0, time: 0, root: x.root, event: window, child: 0, root_x: rx, root_y: ry, event_x: ex, event_y: ey, state: KeyButMask::from(0_u16), same_screen: true };
            x.conn.send_event(true, window, mask, e).map_err(failed)?;
        }
    }
    sync(x)
}
