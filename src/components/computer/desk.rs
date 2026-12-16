//! A few plain questions about the desktop for `Kun --dive-check` (`dive/check_macos.rs`). They read no text, keep no
//! picture and act on no app.

use super::{backend::Permissions, unsupported::native};

#[must_use]
pub fn permissions() -> Permissions {
    native().permissions()
}

/// The id of the app in front.
#[must_use]
pub fn front() -> Option<String> {
    native().frontmost_app().ok().flatten().map(|a| a.id)
}

/// Moves the pointer to where it already is, so that one event of Kun's own exists.
///
/// # Errors
/// Why the system refused.
pub fn nudge() -> Result<(), String> {
    let b = native();
    b.pointer_position().and_then(|p| b.pointer_move(p)).map_err(|e| e.to_string())
}

/// Whether a screenshot as an agent gets it, with Kun left out, still shows a patch of pure magenta (the test panel).
///
/// # Errors
/// Why there is no picture.
pub fn shows_magenta() -> Result<bool, String> {
    let b = native();
    let d = b.displays().map_err(|e| e.to_string())?.into_iter().find(|d| d.primary).ok_or("no main screen")?;
    let own: Vec<String> = b.list_apps().map_err(|e| e.to_string())?.into_iter().filter(|a| a.is_self).map(|a| a.id).collect();
    let picture = b.capture_display(d.id, &own).map_err(|e| e.to_string())?.image;
    // The panel is 560 x 64 points; a photo or an icon may have a few such pixels.
    Ok(picture.pixels().filter(|p| p[0] > 225 && p[1] < 70 && p[2] > 225).count() > 10_000)
}
