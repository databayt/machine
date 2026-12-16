//! macOS: which element is at a point of the screen, for one app or for whatever is on top.
#![allow(unsafe_code, reason = "Accessibility calls; each block says why it is sound")]

use std::ptr::NonNull;

use objc2_application_services::{AXError, AXUIElement};
use objc2_core_foundation::CFRetained;

use super::{
    macos_ax::{TIMEOUT_SECS, app_element},
    scale::Pt,
};

/// The element of one app at a point, even when another app's window covers it.
#[must_use]
pub(super) fn element_at(pid: i32, p: Pt) -> Option<CFRetained<AXUIElement>> {
    hit(&app_element(pid), p)
}

/// What a real click at a point lands on, when that belongs to the app. `None` when something else is on top.
#[must_use]
pub(super) fn top_element_at(pid: i32, p: Pt) -> Option<CFRetained<AXUIElement>> {
    // SAFETY: the system-wide element always exists; the timeout is a plain setter.
    let all = unsafe {
        let el = AXUIElement::new_system_wide();
        let _ = el.set_messaging_timeout(TIMEOUT_SECS);
        el
    };
    hit(&all, p).filter(|el| {
        let mut owner = 0;
        // SAFETY: `owner` is a valid out pointer for the length of the call.
        unsafe { el.pid(NonNull::from(&mut owner)) == AXError::Success && owner == pid }
    })
}

fn hit(root: &AXUIElement, p: Pt) -> Option<CFRetained<AXUIElement>> {
    let mut out: *const AXUIElement = std::ptr::null();
    // SAFETY: `out` is a valid out pointer; on success the call hands back a retained element.
    let err = unsafe { root.copy_element_at_position(narrow(p.x), narrow(p.y), NonNull::from(&mut out)) };
    // SAFETY: a non-null element from a successful call is owned by us.
    NonNull::new(out.cast_mut()).filter(|_| err == AXError::Success).map(|p| unsafe { CFRetained::from_raw(p) })
}

#[allow(clippy::cast_possible_truncation, reason = "screen coordinates fit an f32 exactly enough for a hit test")]
fn narrow(v: f64) -> f32 {
    v as f32
}
