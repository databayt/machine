//! macOS: the listener. A listen-only event tap on its own thread; it can change or hold back nothing. Of a key it
//! passes on one thing: Esc, the talk key, or "a key". Needs Input Monitoring (or Accessibility, which includes it).
//! Learned from freefall's `InputTap.swift` and `DeskDive`'s `monitor.rs`.
#![allow(unsafe_code, reason = "CoreGraphics event tap and run loop calls; each block says why it is sound")]

use std::{
    ffi::c_void,
    ptr::NonNull,
    sync::mpsc::{Receiver, Sender, channel},
    thread,
    time::Duration,
};

use objc2_core_foundation::{CFMachPort, CFRetained, CFRunLoop, kCFRunLoopCommonModes};
use objc2_core_graphics::{CGEvent, CGEventField, CGEventTapLocation, CGEventTapOptions, CGEventTapPlacement, CGEventTapProxy, CGEventType, CGPreflightListenEventAccess, CGRequestListenEventAccess};

use super::takeover::Input;
use crate::computer::OWN_EVENT;

const ESC: i64 = 53;
/// fn (the Globe key).
const FN: i64 = 63;
/// The fn bit of the event's flags (`kCGEventFlagMaskSecondaryFn`).
const FN_DOWN: u64 = 0x0080_0000;
/// What the Globe key also sends when it is let go; it is not a key the person typed.
const GLOBE: i64 = 179;

/// An event, and whether Kun made it itself.
pub(super) type Heard = (Input, bool);

struct Shared {
    out: Sender<Heard>,
}

fn input_of(kind: CGEventType, event: &CGEvent) -> Option<Input> {
    let field = |f| CGEvent::integer_value_field(Some(event), f);
    Some(match kind {
        CGEventType::KeyDown if field(CGEventField::KeyboardEventKeycode) == ESC => Input::Esc { repeat: field(CGEventField::KeyboardEventAutorepeat) != 0 },
        CGEventType::KeyDown | CGEventType::KeyUp if field(CGEventField::KeyboardEventKeycode) == GLOBE => return None,
        CGEventType::KeyDown => Input::Key { modifier: false },
        CGEventType::FlagsChanged if field(CGEventField::KeyboardEventKeycode) == FN => Input::Talk { down: CGEvent::flags(Some(event)).0 & FN_DOWN != 0 },
        CGEventType::FlagsChanged => Input::Key { modifier: true },
        CGEventType::LeftMouseDown | CGEventType::RightMouseDown | CGEventType::OtherMouseDown => Input::Click,
        CGEventType::ScrollWheel => Input::Scroll,
        CGEventType::MouseMoved => {
            let side = |f| f64::from(i32::try_from(field(f)).unwrap_or(0));
            Input::Move(side(CGEventField::MouseEventDeltaX).hypot(side(CGEventField::MouseEventDeltaY)))
        }
        _ => return None,
    })
}

unsafe extern "C-unwind" fn heard(_proxy: CGEventTapProxy, kind: CGEventType, event: NonNull<CGEvent>, info: *mut c_void) -> *mut CGEvent {
    // SAFETY: `info` is the `Shared` the listening thread keeps alive for as long as its run loop runs.
    let shared = unsafe { &*info.cast::<Shared>() };
    if kind == CGEventType::TapDisabledByTimeout || kind == CGEventType::TapDisabledByUserInput {
        let _ = shared.out.send((Input::Lost, false));
        CFRunLoop::current().inspect(|l| l.stop());
        return event.as_ptr();
    }
    // SAFETY: the system passes a valid event for the length of the call.
    let e = unsafe { event.as_ref() };
    if let Some(input) = input_of(kind, e) {
        let own = CGEvent::integer_value_field(Some(e), CGEventField::EventSourceUserData) == i64::from(OWN_EVENT);
        let _ = shared.out.send((input, own));
    }
    event.as_ptr()
}

/// Whether the system lets Kun listen. Asks nothing.
pub(super) fn allowed() -> bool {
    CGPreflightListenEventAccess()
}

/// Asks macOS to show its question about Input Monitoring, and puts Kun in that list of System Settings.
#[cfg_attr(not(feature = "voice"), allow(dead_code, reason = "used by the talk key, which needs voice"))]
pub(super) fn ask() {
    let _ = CGRequestListenEventAccess();
}

/// Starts listening on a thread of its own. The receiver ends when the listener does.
///
/// # Errors
/// A sentence for the person when the system does not give a listener.
pub(super) fn listen() -> Result<Receiver<Heard>, String> {
    let (out, input) = channel();
    let (ready, started) = channel();
    thread::Builder::new().name("dive-listener".into()).spawn(move || listening(out, &ready)).map_err(|e| e.to_string())?;
    started.recv_timeout(Duration::from_secs(3)).map_err(|_| "the listener did not start".to_owned())??;
    Ok(input)
}

fn listening(out: Sender<Heard>, ready: &Sender<Result<(), String>>) {
    let kinds = [
        CGEventType::KeyDown,
        CGEventType::FlagsChanged,
        CGEventType::LeftMouseDown,
        CGEventType::RightMouseDown,
        CGEventType::OtherMouseDown,
        CGEventType::ScrollWheel,
        CGEventType::MouseMoved,
    ];
    let mask = kinds.iter().fold(0_u64, |m, k| m | (1 << k.0));
    let lost = out.clone();
    let shared = Box::new(Shared { out });
    let info = std::ptr::from_ref(&*shared).cast_mut().cast::<c_void>();
    // SAFETY: the callback has the right signature, and `shared` lives until the run loop below has ended.
    let tap: Option<CFRetained<CFMachPort>> = unsafe { CGEvent::tap_create(CGEventTapLocation::AnnotatedSessionEventTap, CGEventTapPlacement::HeadInsertEventTap, CGEventTapOptions::ListenOnly, mask, Some(heard), info) };
    let source = tap.as_deref().and_then(|t| CFMachPort::new_run_loop_source(None, Some(t), 0));
    let (Some(tap), Some(source), Some(here)) = (tap, source, CFRunLoop::current()) else {
        let _ = ready.send(Err("macOS gave no listener: turn on Input Monitoring for Kun in System Settings > Privacy & Security".to_owned()));
        return;
    };
    // SAFETY: a constant of the system.
    here.add_source(Some(&source), unsafe { kCFRunLoopCommonModes });
    CGEvent::tap_enable(&tap, true);
    let _ = ready.send(Ok(()));
    CFRunLoop::run();
    CGEvent::tap_enable(&tap, false);
    tap.invalidate();
    let _ = lost.send((Input::Lost, false));
    drop(shared);
}
