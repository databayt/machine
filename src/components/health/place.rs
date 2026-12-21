//! What the page tells the relaunch (databayt/machine#293): where the person is, so the new version opens
//! there, and whether something on the screen would be lost (an unsent message, a call, a voice talk).
//!
//! The page pushes both when they change. It is never asked: a hidden webview may be suspended and not answer.

use std::sync::{Mutex, PoisonError};

/// Longer addresses are not kept.
const URL_MAX: usize = 2048;

#[derive(Debug, Default)]
struct Page {
    url: Option<String>,
    held: bool,
}

static PAGE: Mutex<Page> = Mutex::new(Page { url: None, held: false });
/// Where the last run was left, from the relaunch marker; the page takes it once.
static BACK: Mutex<Option<String>> = Mutex::new(None);

/// An address inside the app: `/en/…` or `/ar/…`, nothing that could leave it.
#[must_use]
pub(super) fn valid_url(url: &str) -> bool {
    url.len() <= URL_MAX
        && (url.starts_with("/en/") || url.starts_with("/ar/"))
        && !url.contains("//")
        && !url.contains('\\')
        && !url.chars().any(char::is_control)
}

/// Keeps what the page said. An address that is not the app's own is dropped.
pub(super) fn set(url: Option<String>, held: bool) {
    let mut p = PAGE.lock().unwrap_or_else(PoisonError::into_inner);
    p.url = url.filter(|u| valid_url(u));
    p.held = held;
}

/// True while the page holds something a restart would lose.
pub(super) fn held() -> bool {
    PAGE.lock().unwrap_or_else(PoisonError::into_inner).held
}

pub(super) fn url() -> Option<String> {
    PAGE.lock().unwrap_or_else(PoisonError::into_inner).url.clone()
}

/// The marker's address, kept until the page asks for it.
pub(super) fn keep_back(url: Option<String>) {
    *BACK.lock().unwrap_or_else(PoisonError::into_inner) = url.filter(|u| valid_url(u));
}

pub(super) fn take_back() -> Option<String> {
    BACK.lock().unwrap_or_else(PoisonError::into_inner).take()
}

#[cfg(test)]
#[path = "place_test.rs"]
mod tests;
