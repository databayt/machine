//! Windows: the clipboard as text (`CF_UNICODETEXT`).
#![allow(unsafe_code, reason = "Win32 clipboard calls; every block is one call, and the clipboard is always closed")]

use std::{thread::sleep, time::Duration};

use windows::Win32::{
    Foundation::{GlobalFree, HANDLE, HGLOBAL},
    System::{
        DataExchange::{CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, SetClipboardData},
        Memory::{GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalUnlock},
        Ole::CF_UNICODETEXT,
    },
};

use super::backend::{BResult, BackendError};

struct Open;

impl Open {
    /// Another app may hold the clipboard for a moment: ask a few times.
    fn take() -> BResult<Self> {
        for _ in 0..10 {
            // SAFETY: a plain call with no window as owner.
            if unsafe { OpenClipboard(None) }.is_ok() {
                return Ok(Self);
            }
            sleep(Duration::from_millis(20));
        }
        Err(BackendError::Failed("the clipboard is in use by another app".to_owned()))
    }
}

impl Drop for Open {
    fn drop(&mut self) {
        // SAFETY: closes the clipboard this value opened.
        let _ = unsafe { CloseClipboard() };
    }
}

/// The text on the clipboard (empty when it holds none).
///
/// # Errors
/// `Failed` when the clipboard stays busy.
pub(super) fn read() -> BResult<String> {
    let _open = Open::take()?;
    // SAFETY: the handle belongs to the clipboard while it is open; the locked block is a NUL-ended UTF-16 string.
    unsafe {
        let Ok(h) = GetClipboardData(u32::from(CF_UNICODETEXT.0)) else { return Ok(String::new()) };
        let g = HGLOBAL(h.0);
        let p = GlobalLock(g).cast::<u16>();
        if p.is_null() {
            return Ok(String::new());
        }
        let mut len = 0;
        while *p.add(len) != 0 {
            len += 1;
        }
        let text = String::from_utf16_lossy(std::slice::from_raw_parts(p, len));
        let _ = GlobalUnlock(g);
        Ok(text)
    }
}

/// Puts text on the clipboard.
///
/// # Errors
/// `Failed` when the clipboard is busy or the system has no memory for it.
pub(super) fn write(text: &str) -> BResult<()> {
    let units: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
    let bytes = units.len() * 2;
    let _open = Open::take()?;
    // SAFETY: the block is sized for the copy; once the clipboard owns it, it is not freed here.
    unsafe {
        EmptyClipboard().map_err(|e| BackendError::Failed(format!("the clipboard could not be emptied: {e}")))?;
        let g = GlobalAlloc(GMEM_MOVEABLE, bytes).map_err(|e| BackendError::Failed(format!("no memory for the clipboard: {e}")))?;
        let p = GlobalLock(g).cast::<u16>();
        if p.is_null() {
            let _ = GlobalFree(Some(g));
            return Err(BackendError::Failed("no memory for the clipboard".to_owned()));
        }
        std::ptr::copy_nonoverlapping(units.as_ptr(), p, units.len());
        let _ = GlobalUnlock(g);
        if let Err(e) = SetClipboardData(u32::from(CF_UNICODETEXT.0), Some(HANDLE(g.0))) {
            let _ = GlobalFree(Some(g));
            return Err(BackendError::Failed(format!("the clipboard did not take the text: {e}")));
        }
    }
    Ok(())
}
