use sha2::{Digest, Sha256};
use tauri::{
    AppHandle, LogicalPosition, LogicalSize, Manager, Position, Runtime, Size, WebviewUrl,
    webview::{NewWindowResponse, PermissionKind, PermissionResponse, WebviewBuilder},
};

use super::{
    config::{NO_GOOGLE_JS, PARKED, SAFARI_UA},
    types::{Rect, Seat, WebError},
    validation::{allowed_navigation, google_signin, mic_allowed},
};

/// What the ask loop needs from the app window; implemented by [`AppHandle`] so the loop does not
/// carry the runtime type (the driver reaches it through a global).
pub(super) trait Backend: Send + Sync {
    fn seat_exists(&self, id: &str) -> bool;
    /// Creates the seat's webview. `visible: false` parks it off-screen and hides it.
    fn create_seat(&self, seat: &Seat, init: &str, rect: Rect, visible: bool) -> Result<(), WebError>;
    fn place_seat(&self, id: &str, rect: Rect, focus: bool) -> Result<(), WebError>;
    fn hide_seat(&self, id: &str) -> Result<(), WebError>;
    /// Shows the seat at `rect` underneath the app's page: running, unseen (live voice).
    fn place_seat_behind(&self, id: &str, rect: Rect) -> Result<(), WebError>;
    /// The main window: `(visible, minimized)`; `show` brings it up without taking focus (local tests).
    fn main_window(&self, show: bool) -> (bool, bool);
    fn hide_all_seats(&self);
    fn close_seat(&self, id: &str);
    fn eval_seat(&self, id: &str, js: String, done: Box<dyn Fn(String) + Send>) -> Result<(), WebError>;
    /// Sends the seat's webview to `url` (https only; the caller has checked it belongs to the seat).
    fn navigate_seat(&self, id: &str, url: &str) -> Result<(), WebError>;
    /// The seat's `<id>-config` page is open in the seat's own data store: no second webview may use it.
    fn config_page_open(&self, _id: &str) -> bool {
        false
    }
}

fn label(id: &str) -> String {
    format!("web-{id}")
}

/// The stable 16-byte id of a seat's persistent macOS data store.
#[must_use]
pub fn store_id(seat: &str) -> [u8; 16] {
    let digest = Sha256::digest(format!("org.databayt.machine/web/{seat}").as_bytes());
    let mut out = [0_u8; 16];
    out.copy_from_slice(&digest[..16]);
    out
}

pub(super) fn page_label(id: &str) -> String {
    format!("web-page-{id}")
}

pub(super) fn webview_err(e: impl std::fmt::Display) -> WebError {
    WebError::Webview(e.to_string())
}

pub(super) fn logical(rect: Rect) -> (LogicalPosition<f64>, LogicalSize<f64>) {
    (LogicalPosition::new(rect.x, rect.y), LogicalSize::new(rect.width.max(1.0), rect.height.max(1.0)))
}

/// Creates a child webview of the `main` window for a seat or a task page: https only, a sign-in popup loads in
/// the webview itself, and the login survives restarts (a macOS persistent store keyed by `store_key`, else a
/// data directory `<machine dir>/web/<store_key>`). `visible: false` parks it off-screen and hides it.
pub(super) fn create_child<R: Runtime>(app: &AppHandle<R>, name: &str, url: tauri::Url, init: &str, store_key: &str, rect: Rect, visible: bool) -> Result<(), WebError> {
    let window = app.get_window("main").ok_or(WebError::NoWindow)?;
    let handle = app.clone();
    let nav_label = name.to_owned();
    // Windows: Google refuses an embedded browser's sign-in (machine#198), so its button is hidden and its page refused.
    let windows = cfg!(target_os = "windows");
    let init = if windows { format!("{init}\n{NO_GOOGLE_JS}") } else { init.to_owned() };
    let mut builder = WebviewBuilder::new(name, WebviewUrl::External(url))
        .initialization_script(init)
        .focused(visible)
        .on_navigation(move |to| allowed_navigation(to) && !(windows && google_signin(to)))
        // Mic for ChatGPT's voice mode only; never the camera, nothing else (machine#183).
        .on_permission_request(|webview, kind| match kind {
            PermissionKind::Microphone if mic_allowed(webview.url().ok().as_ref()) => PermissionResponse::Allow,
            _ => PermissionResponse::Deny,
        })
        // A sign-in popup (`window.open`) loads in the webview itself, so the flow stays in one webview.
        .on_new_window(move |url, _features| {
            if allowed_navigation(&url)
                && !(windows && google_signin(&url))
                && let Some(w) = handle.get_webview(&nav_label)
            {
                let _ = w.navigate(url);
            }
            NewWindowResponse::Deny
        });
    if cfg!(target_os = "macos") {
        builder = builder.user_agent(SAFARI_UA).data_store_identifier(store_id(store_key));
    } else if let Ok(dir) = crate::pack::machine_dir() {
        builder = builder.data_directory(dir.join("web").join(store_key));
    }
    let start = if visible { rect } else { PARKED };
    let (pos, size) = logical(start);
    let webview = window.add_child(builder, pos, size).map_err(webview_err)?;
    if store_key == super::voice::SEAT {
        awake_when_covered(&webview);
    }
    if !visible {
        webview.hide().map_err(webview_err)?;
    }
    Ok(())
}

impl<R: Runtime> Backend for AppHandle<R> {
    fn seat_exists(&self, id: &str) -> bool {
        self.get_webview(&label(id)).is_some()
    }

    fn create_seat(&self, seat: &Seat, init: &str, rect: Rect, visible: bool) -> Result<(), WebError> {
        let url: tauri::Url = seat.url.parse().map_err(webview_err)?;
        create_child(self, &label(&seat.id), url, init, &seat.id, rect, visible)
    }

    fn place_seat(&self, id: &str, rect: Rect, focus: bool) -> Result<(), WebError> {
        let w = self.get_webview(&label(id)).ok_or_else(|| WebError::NotOpen(id.to_owned()))?;
        let (pos, size) = logical(rect);
        w.set_bounds(tauri::Rect { position: Position::Logical(pos), size: Size::Logical(size) }).map_err(webview_err)?;
        restack(&w, true);
        w.show().map_err(webview_err)?;
        if focus {
            w.set_focus().map_err(webview_err)?;
        }
        Ok(())
    }

    fn main_window(&self, show: bool) -> (bool, bool) {
        let Some(w) = self.get_window("main") else { return (false, false) };
        if show {
            let _ = w.unminimize();
            let _ = w.show();
        }
        (w.is_visible().unwrap_or(false), w.is_minimized().unwrap_or(false))
    }

    fn place_seat_behind(&self, id: &str, rect: Rect) -> Result<(), WebError> {
        let w = self.get_webview(&label(id)).ok_or_else(|| WebError::NotOpen(id.to_owned()))?;
        let (pos, size) = logical(rect);
        w.set_bounds(tauri::Rect { position: Position::Logical(pos), size: Size::Logical(size) }).map_err(webview_err)?;
        restack(&w, false);
        w.show().map_err(webview_err)
    }

    fn hide_seat(&self, id: &str) -> Result<(), WebError> {
        match self.get_webview(&label(id)) {
            Some(w) => w.hide().map_err(webview_err),
            None => Ok(()),
        }
    }

    fn hide_all_seats(&self) {
        for (name, w) in self.webviews() {
            if name.starts_with("web-") {
                let _ = w.hide();
            }
        }
    }

    fn close_seat(&self, id: &str) {
        if let Some(w) = self.get_webview(&label(id)) {
            let _ = w.close();
        }
    }

    fn eval_seat(&self, id: &str, js: String, done: Box<dyn Fn(String) + Send>) -> Result<(), WebError> {
        let w = self.get_webview(&label(id)).ok_or_else(|| WebError::NotOpen(id.to_owned()))?;
        w.eval_with_callback(js, done).map_err(webview_err)
    }

    fn navigate_seat(&self, id: &str, url: &str) -> Result<(), WebError> {
        let w = self.get_webview(&label(id)).ok_or_else(|| WebError::NotOpen(id.to_owned()))?;
        let url: tauri::Url = url.parse().map_err(|_| WebError::BadPage)?;
        if !allowed_navigation(&url) {
            return Err(WebError::BadPage);
        }
        w.navigate(url).map_err(webview_err)
    }

    fn config_page_open(&self, id: &str) -> bool {
        self.get_webview(&task_label(&format!("{id}-config"))).is_some()
    }
}

/// The webview label of a task page. It starts with `web-`, so hiding the seats hides it too.
#[must_use]
pub fn task_label(id: &str) -> String {
    format!("web-task-{id}")
}

/// The ChatGPT seat carries live voice: WebKit must not freeze it when the Kun window is covered by another window
/// (`visibilityState` hidden, no frames, the call stalls). `-[WKWebView _setWindowOcclusionDetectionEnabled:]` is
/// WebKit's own switch for this (the one Safari uses for picture-in-picture); asked only when the view answers it.
#[cfg(target_os = "macos")]
#[allow(unsafe_code, reason = "one Objective-C message to the seat's own WKWebView, guarded by respondsToSelector")]
fn awake_when_covered<R: Runtime>(webview: &tauri::Webview<R>) {
    let _ = webview.with_webview(|pv| {
        use objc2::{msg_send, runtime::AnyObject, sel};
        let view = pv.inner().cast::<AnyObject>();
        if view.is_null() {
            return;
        }
        // SAFETY: `view` is the live WKWebView tauri hands this closure on the main thread; both selectors take and
        // return plain C values.
        unsafe {
            let answers: bool = msg_send![view, respondsToSelector: sel!(_setWindowOcclusionDetectionEnabled:)];
            if answers {
                let _: () = msg_send![view, _setWindowOcclusionDetectionEnabled: false];
            }
        }
    });
}

#[cfg(not(target_os = "macos"))]
fn awake_when_covered<R: Runtime>(_webview: &tauri::Webview<R>) {}

/// Moves the seat's view to the bottom (`front: false`) or top of the window's views. At the bottom the app's own page
/// covers it: full size and running (occlusion detection is off for the voice seat), yet unseen and out of the
/// pointer's way. The Brainstorm panel brings it back to the top when it shows the seat.
#[cfg(target_os = "macos")]
#[allow(unsafe_code, reason = "two AppKit messages to the seat's own view on the main thread")]
pub(super) fn restack<R: Runtime>(webview: &tauri::Webview<R>, front: bool) {
    let _ = webview.with_webview(move |pv| {
        use objc2::{msg_send, runtime::AnyObject};
        let view = pv.inner().cast::<AnyObject>();
        if view.is_null() {
            return;
        }
        // SAFETY: `view` is the live WKWebView, on the main thread; `superview` may be nil (checked). Re-adding a
        // subview to its own superview only reorders it. NSWindowAbove = 1, NSWindowBelow = -1.
        unsafe {
            let parent: *mut AnyObject = msg_send![view, superview];
            if parent.is_null() {
                return;
            }
            let place: isize = if front { 1 } else { -1 };
            let none: *mut AnyObject = std::ptr::null_mut();
            let _: () = msg_send![parent, addSubview: view, positioned: place, relativeTo: none];
        }
    });
}

#[cfg(not(target_os = "macos"))]
pub(super) fn restack<R: Runtime>(_webview: &tauri::Webview<R>, _front: bool) {}
