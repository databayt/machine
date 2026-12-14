//! The microphone for the app's own page, without the webview's own Allow/Block prompt (machine#217). On Windows `WebView2`
//! asks the person every time the page wants the microphone, and remembers a Block for good. The app answers the request
//! itself for the main window's own page, and when that page first loads it resets a remembered Block (`mic_win.rs`).
//! On a Mac and on Linux this changes nothing: macOS grants the page already, and the handler is only set on Windows.

use tauri::webview::{PermissionKind, PermissionResponse};

/// Whether `url` is the app's own page: the bundled UI on Windows (`http(s)://tauri.localhost`), the `tauri` scheme
/// elsewhere, and, in a dev build only, the dev server on `localhost` or `127.0.0.1`. No URL is not the app's page.
#[must_use]
pub(super) fn own_page(url: Option<&tauri::Url>, dev: bool) -> bool {
    let Some(url) = url else { return false };
    match url.scheme() {
        "tauri" => true,
        "http" | "https" => match url.host_str() {
            Some("tauri.localhost") => true,
            Some("localhost" | "127.0.0.1") => dev,
            _ => false,
        },
        _ => false,
    }
}

/// Whether to answer a permission request with Allow: the microphone, asked by the main window, on the app's own page.
#[must_use]
pub(super) fn grants(label: &str, mic: bool, url: Option<&tauri::Url>, dev: bool) -> bool {
    label == "main" && mic && own_page(url, dev)
}

/// The app's answer to a webview's permission request: only the microphone, only the main window, only the app's own page
/// are allowed. Every other request is answered as before (`Default`: the webview's own rule).
#[must_use]
#[allow(clippy::needless_pass_by_value)] // the handler type tauri asks for takes the webview by value
pub fn permission<R: tauri::Runtime>(webview: tauri::Webview<R>, kind: PermissionKind) -> PermissionResponse {
    if grants(webview.label(), matches!(kind, PermissionKind::Microphone), webview.url().ok().as_ref(), cfg!(debug_assertions)) {
        PermissionResponse::Allow
    } else {
        PermissionResponse::Default
    }
}

/// Runs when a page starts or finishes loading in a webview (`url` is the page). On Windows the main window's own page gets
/// a remembered Allow for the microphone, which replaces a Block the person pressed once. A failure (an old `WebView2`
/// runtime) is not an error: the prompt stays.
pub(super) fn on_page<R: tauri::Runtime>(webview: &tauri::Webview<R>, url: &tauri::Url) {
    #[cfg(windows)]
    remember_allow(webview, url);
    #[cfg(not(windows))]
    let _ = (webview, url);
}

/// Until it has worked once in this run, on each load of the app's own page. It waits for a page because a webview that
/// was just created still reports `about:blank`, and the Allow is written for the page's origin. A call that fails is
/// tried again at the next page event.
#[cfg(windows)]
fn remember_allow<R: tauri::Runtime>(webview: &tauri::Webview<R>, url: &tauri::Url) {
    use std::sync::atomic::{AtomicBool, Ordering};
    static DONE: AtomicBool = AtomicBool::new(false);
    if webview.label() != "main" || !own_page(Some(url), cfg!(debug_assertions)) || DONE.load(Ordering::Acquire) {
        return;
    }
    let origin = url.origin().ascii_serialization();
    let _ = webview.with_webview(move |pv| match super::mic_win::allow(&pv.controller(), &origin) {
        Ok(()) => DONE.store(true, Ordering::Release),
        Err(e) => tracing::debug!("voice mic permission: {e}"),
    });
}

#[cfg(test)]
#[path = "mic_test.rs"]
mod tests;
