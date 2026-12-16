//! macOS: synthetic input. Full screen events go to the HID tap (the real pointer and keyboard); background events
//! go to one process with `CGEventPostToPid`, which neither moves the pointer nor takes the focus. Both need the
//! Accessibility grant, and typing is refused while Secure Input is on.
#![allow(unsafe_code, reason = "CoreGraphics event calls through the objc2 bindings; the only unsafe call sets a Unicode string")]

use std::time::Duration;

use objc2_core_foundation::{CFRetained, CGPoint};
use objc2_core_graphics::{CGEvent, CGEventField, CGEventFlags, CGEventSource, CGEventSourceStateID, CGEventTapLocation, CGEventType, CGMouseButton, CGScrollEventUnit};

use super::{
    backend::{BResult, BackendError, Button},
    config::OWN_EVENT,
    halt,
    macos_apps, macos_ax,
    macos_keys::{Chord, Key, Piece, RETURN, TAB, pieces, wheel},
    scale::Pt,
};

const DRAG_STEPS: u32 = 12;

/// Where an event goes: the real pointer and keyboard, or one process.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Sink {
    Hid,
    Pid(i32),
}

fn pause(millis: u64) {
    halt::pause(Duration::from_millis(millis));
}

fn cg(p: Pt) -> CGPoint {
    CGPoint { x: p.x, y: p.y }
}

fn broken() -> BackendError {
    BackendError::Failed("the system would not create the input event".to_owned())
}

/// Input needs Accessibility; without it the system drops events silently, so say so first.
///
/// # Errors
/// `PermissionDenied` when Accessibility is off.
pub(super) fn require_trusted() -> BResult<()> {
    if macos_ax::trusted() { Ok(()) } else { Err(BackendError::PermissionDenied(format!("{}.", super::macos_capture::NEEDS_AX))) }
}

/// Typing and keys are refused while a password field somewhere holds the keyboard.
///
/// # Errors
/// `SecureInput` when Secure Input is on.
pub(super) fn require_not_secure() -> BResult<()> {
    if macos_apps::secure_input_active() { Err(BackendError::SecureInput) } else { Ok(()) }
}

fn source(sink: Sink) -> BResult<CFRetained<CGEventSource>> {
    let state = if matches!(sink, Sink::Hid) { CGEventSourceStateID::HIDSystemState } else { CGEventSourceStateID::Private };
    CGEventSource::new(state).ok_or_else(broken)
}

fn post(sink: Sink, event: &CGEvent) {
    CGEvent::set_integer_value_field(Some(event), CGEventField::EventSourceUserData, i64::from(OWN_EVENT));
    match sink {
        Sink::Hid => CGEvent::post(CGEventTapLocation::HIDEventTap, Some(event)),
        Sink::Pid(pid) => CGEvent::post_to_pid(pid, Some(event)),
    }
}

/// Where the pointer is, in global points.
///
/// # Errors
/// `Failed` when the system gives no event to read it from.
pub(super) fn pointer_position() -> BResult<Pt> {
    let ev = CGEvent::new(None).ok_or_else(broken)?;
    let p = CGEvent::location(Some(&ev));
    Ok(Pt { x: p.x, y: p.y })
}

fn kinds(button: Button) -> (CGEventType, CGEventType, CGEventType, CGMouseButton) {
    match button {
        Button::Left => (CGEventType::LeftMouseDown, CGEventType::LeftMouseUp, CGEventType::LeftMouseDragged, CGMouseButton::Left),
        Button::Right => (CGEventType::RightMouseDown, CGEventType::RightMouseUp, CGEventType::RightMouseDragged, CGMouseButton::Right),
        Button::Middle => (CGEventType::OtherMouseDown, CGEventType::OtherMouseUp, CGEventType::OtherMouseDragged, CGMouseButton::Center),
    }
}

struct Mouse {
    sink: Sink,
    flags: u64,
    window: Option<u64>,
}

impl Mouse {
    fn send(&self, kind: CGEventType, at: Pt, button: CGMouseButton, state: i64) -> BResult<()> {
        let src = source(self.sink)?;
        let ev = CGEvent::new_mouse_event(Some(&src), kind, cg(at), button).ok_or_else(broken)?;
        CGEvent::set_integer_value_field(Some(&ev), CGEventField::MouseEventClickState, state);
        CGEvent::set_flags(Some(&ev), CGEventFlags(self.flags));
        if let Some(w) = self.window {
            let id = i64::try_from(w).unwrap_or(0);
            CGEvent::set_integer_value_field(Some(&ev), CGEventField::MouseEventWindowUnderMousePointer, id);
            CGEvent::set_integer_value_field(Some(&ev), CGEventField::MouseEventWindowUnderMousePointerThatCanHandleThisEvent, id);
        }
        post(self.sink, &ev);
        Ok(())
    }
}

/// Moves the real pointer (a drag event while a button is held down).
///
/// # Errors
/// `PermissionDenied` without Accessibility.
pub(super) fn pointer_move(to: Pt, held: Option<Button>) -> BResult<()> {
    require_trusted()?;
    let mouse = Mouse { sink: Sink::Hid, flags: 0, window: None };
    match held {
        Some(b) => {
            let (_, _, dragged, button) = kinds(b);
            mouse.send(dragged, to, button, 1)
        }
        None => mouse.send(CGEventType::MouseMoved, to, CGMouseButton::Left, 0),
    }
}

/// A button down or up where the pointer is.
///
/// # Errors
/// `PermissionDenied` without Accessibility.
pub(super) fn pointer_button(button: Button, down: bool) -> BResult<()> {
    require_trusted()?;
    let (pressed, released, _, btn) = kinds(button);
    Mouse { sink: Sink::Hid, flags: 0, window: None }.send(if down { pressed } else { released }, pointer_position()?, btn, 1)
}

/// `count` clicks at `at`. On the real pointer it moves there first; to a process it does not move anything.
///
/// # Errors
/// `PermissionDenied` without Accessibility.
pub(super) fn click(sink: Sink, window: Option<u64>, at: Pt, button: Button, count: u8, flags: u64) -> BResult<()> {
    require_trusted()?;
    let mouse = Mouse { sink, flags, window };
    let (down, up, _, btn) = kinds(button);
    if sink == Sink::Hid {
        mouse.send(CGEventType::MouseMoved, at, CGMouseButton::Left, 0)?;
        pause(20);
    }
    for n in 1..=i64::from(count.max(1)) {
        mouse.send(down, at, btn, n)?;
        pause(12);
        mouse.send(up, at, btn, n)?;
        pause(12);
    }
    Ok(())
}

/// Press at `from`, drag in steps to `to`, release.
///
/// # Errors
/// `PermissionDenied` without Accessibility.
pub(super) fn drag(sink: Sink, window: Option<u64>, from: Pt, to: Pt) -> BResult<()> {
    require_trusted()?;
    let mouse = Mouse { sink, flags: 0, window };
    let (down, up, dragged, button) = kinds(Button::Left);
    if sink == Sink::Hid {
        mouse.send(CGEventType::MouseMoved, from, CGMouseButton::Left, 0)?;
        pause(20);
    }
    mouse.send(down, from, button, 1)?;
    pause(30);
    for step in (1..=DRAG_STEPS).take_while(|_| !halt::stopped()) {
        let along = f64::from(step) / f64::from(DRAG_STEPS);
        mouse.send(dragged, Pt { x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along }, button, 1)?;
        pause(10);
    }
    // Stopped half way: put it back where it was, not where it was going.
    let end = if halt::stopped() { from } else { to };
    if halt::stopped() {
        mouse.send(dragged, from, button, 1)?;
    }
    mouse.send(up, end, button, 1)
}

/// Scroll lines at `at`: `dy > 0` scrolls down and `dx > 0` scrolls right, as the executor says (the wheel's own
/// sign is the other way round).
///
/// # Errors
/// `PermissionDenied` without Accessibility.
pub(super) fn scroll(sink: Sink, at: Pt, dx: i32, dy: i32) -> BResult<()> {
    require_trusted()?;
    if sink == Sink::Hid {
        Mouse { sink, flags: 0, window: None }.send(CGEventType::MouseMoved, at, CGMouseButton::Left, 0)?;
        pause(20);
    }
    let src = source(sink)?;
    let ev = CGEvent::new_scroll_wheel_event2(Some(&src), CGScrollEventUnit::Line, 2, -wheel(dy), -wheel(dx), 0).ok_or_else(broken)?;
    CGEvent::set_location(Some(&ev), cg(at));
    post(sink, &ev);
    Ok(())
}

fn key_event(sink: Sink, code: u16, down: bool, flags: u64) -> BResult<()> {
    let src = source(sink)?;
    let ev = CGEvent::new_keyboard_event(Some(&src), code, down).ok_or_else(broken)?;
    CGEvent::set_flags(Some(&ev), CGEventFlags(flags));
    post(sink, &ev);
    Ok(())
}

fn unicode_event(sink: Sink, units: &[u16], down: bool, flags: u64) -> BResult<()> {
    let src = source(sink)?;
    let ev = CGEvent::new_keyboard_event(Some(&src), 0, down).ok_or_else(broken)?;
    // SAFETY: the pointer and the length are those of `units`, which outlives the call.
    unsafe { CGEvent::keyboard_set_unicode_string(Some(&ev), u64::try_from(units.len()).unwrap_or(0), units.as_ptr()) };
    CGEvent::set_flags(Some(&ev), CGEventFlags(flags));
    post(sink, &ev);
    Ok(())
}

/// A chord pressed and released `repeat` times.
///
/// # Errors
/// `PermissionDenied` without Accessibility, `SecureInput` while Secure Input is on.
pub(super) fn chord(sink: Sink, chord: Chord, repeat: u32) -> BResult<()> {
    require_trusted()?;
    require_not_secure()?;
    for _ in 0..repeat.clamp(1, 100) {
        if halt::stopped() {
            return Err(BackendError::Stopped);
        }
        press(sink, chord, 0)?;
    }
    Ok(())
}

/// A chord held down for `millis`, then released.
///
/// # Errors
/// `PermissionDenied` without Accessibility, `SecureInput` while Secure Input is on.
pub(super) fn hold(sink: Sink, chord: Chord, millis: u64) -> BResult<()> {
    require_trusted()?;
    require_not_secure()?;
    press(sink, chord, millis)
}

/// Down, wait, up. `hold_ms` of 0 is a tap.
fn press(sink: Sink, chord: Chord, hold_ms: u64) -> BResult<()> {
    let units = match chord.key {
        Key::Code(c) => {
            key_event(sink, c, true, chord.flags)?;
            pause(hold_ms.max(8));
            return key_event(sink, c, false, chord.flags);
        }
        Key::Char(c) => c.encode_utf16(&mut [0_u16; 2]).to_vec(),
    };
    unicode_event(sink, &units, true, chord.flags)?;
    pause(hold_ms.max(8));
    unicode_event(sink, &units, false, chord.flags)
}

/// Types text as Unicode key events, so any language and symbol arrives as written. Line breaks and tabs press
/// Return and Tab.
///
/// # Errors
/// `PermissionDenied` without Accessibility, `SecureInput` while Secure Input is on.
pub(super) fn type_text(sink: Sink, text: &str) -> BResult<()> {
    require_trusted()?;
    require_not_secure()?;
    for piece in pieces(text) {
        if halt::stopped() {
            return Err(BackendError::Stopped);
        }
        match piece {
            Piece::Units(u) => {
                unicode_event(sink, &u, true, 0)?;
                unicode_event(sink, &u, false, 0)?;
            }
            Piece::Return => press(sink, Chord { flags: 0, key: Key::Code(RETURN) }, 0)?,
            Piece::Tab => press(sink, Chord { flags: 0, key: Key::Code(TAB) }, 0)?,
        }
        pause(4);
    }
    Ok(())
}
