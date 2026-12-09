//! Linux: the clipboard as text, through `arboard` (X11 selections). On X11 the owner of the selection serves
//! it, so the handle is kept for the life of the app: text written here would be gone the moment a dropped
//! handle stopped answering. On Wayland it reaches the clipboard through `XWayland` only; a failure says so.

use std::sync::{Mutex, PoisonError};

use super::backend::{BResult, BackendError};

static CLIP: Mutex<Option<arboard::Clipboard>> = Mutex::new(None);

fn with<T>(f: impl FnOnce(&mut arboard::Clipboard) -> Result<T, arboard::Error>) -> BResult<T> {
    let mut g = CLIP.lock().unwrap_or_else(PoisonError::into_inner);
    if g.is_none() {
        *g = Some(arboard::Clipboard::new().map_err(|e| BackendError::Failed(format!("the clipboard is not available: {e}")))?);
    }
    let clip = g.as_mut().ok_or_else(|| BackendError::Failed("the clipboard is not available".to_owned()))?;
    f(clip).map_err(|e| BackendError::Failed(format!("the clipboard failed: {e}")))
}

/// The text on the clipboard (empty when it holds none).
///
/// # Errors
/// `Failed` when there is no clipboard to talk to.
pub(super) fn read() -> BResult<String> {
    with(|c| match c.get_text() {
        Err(arboard::Error::ContentNotAvailable) => Ok(String::new()),
        other => other,
    })
}

/// Puts text on the clipboard.
///
/// # Errors
/// `Failed` when the clipboard refuses it.
pub(super) fn write(text: &str) -> BResult<()> {
    with(|c| c.set_text(text.to_owned()))
}
