//! A few plain questions about the desktop for `Kun --dive-check` (`dive/check_macos.rs`) and the start of a request. They read no text, keep no
//! picture and act on no app.
#![allow(unsafe_code, reason = "system calls that take or return a dictionary")]

use objc2_application_services::{AXIsProcessTrustedWithOptions, kAXTrustedCheckOptionPrompt};
use objc2_core_foundation::{CFBoolean, CFDictionary, CFNumber, CFRetained, CFString, CFType};
use objc2_core_graphics::{CGSessionCopyCurrentDictionary, CGRequestListenEventAccess, CGRequestScreenCaptureAccess};

use super::{backend::Permissions, unsupported::native};

#[must_use]
pub fn permissions() -> Permissions {
    native().permissions()
}

/// Asks macOS to show its own question for each permission that is off. It also puts Kun in the lists of System
/// Settings, where the person turns it on.
pub fn ask_permissions() {
    let options = CFDictionary::from_slices(&[
        // SAFETY: a constant of the system.
        unsafe { kAXTrustedCheckOptionPrompt },
    ], &[CFBoolean::new(true)]);
    // SAFETY: the dictionary holds the one key the call reads, with a boolean.
    let _ = unsafe { AXIsProcessTrustedWithOptions(Some(options.as_opaque())) };
    let _ = CGRequestScreenCaptureAccess();
    let _ = CGRequestListenEventAccess();
}

/// Whether the screen is locked: nobody can see the pill or answer it. The system leaves the key out when it is not.
#[must_use]
pub fn locked() -> bool {
    let Some(session) = CGSessionCopyCurrentDictionary() else { return false };
    // SAFETY: the system's session dictionary has strings as keys and property-list objects as values.
    let session = unsafe { CFRetained::cast_unchecked::<CFDictionary<CFString, CFType>>(session) };
    session.get(&CFString::from_static_str("CGSSessionScreenIsLocked")).is_some_and(|v| v.downcast_ref::<CFBoolean>().map_or_else(|| v.downcast_ref::<CFNumber>().and_then(CFNumber::as_i64) == Some(1), CFBoolean::as_bool))
}

/// The id of the app in front, and whether that is Kun.
#[must_use]
pub fn front() -> Option<(String, bool)> {
    native().frontmost_app().ok().flatten().map(|a| (a.id, a.is_self))
}

/// Moves the pointer to where it already is, so that one event of Kun's own exists.
///
/// # Errors
/// Why the system refused.
pub fn nudge() -> Result<(), String> {
    let b = native();
    b.pointer_position().and_then(|p| b.pointer_move(p)).map_err(|e| e.to_string())
}

/// Whether a screenshot shows a patch of pure magenta (the test panel), with Kun left out as an agent gets it, or not.
///
/// # Errors
/// Why there is no picture.
pub fn shows_magenta(leave_kun_out: bool) -> Result<bool, String> {
    let b = native();
    let d = b.displays().map_err(|e| e.to_string())?.into_iter().find(|d| d.primary).ok_or("no main screen")?;
    let own: Vec<String> = b.list_apps().map_err(|e| e.to_string())?.into_iter().filter(|a| leave_kun_out && a.is_self).map(|a| a.id).collect();
    let picture = b.capture_display(d.id, &own).map_err(|e| e.to_string())?.image;
    // The panel is 560 x 64 points; a photo or an icon may have a few such pixels.
    Ok(picture.pixels().filter(|p| p[0] > 225 && p[1] < 70 && p[2] > 225).count() > 10_000)
}
