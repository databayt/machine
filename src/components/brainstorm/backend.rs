use sha2::{Digest, Sha256};
use tauri::{
    AppHandle, LogicalPosition, LogicalSize, Manager, Position, Runtime, Size, WebviewUrl,
    webview::{NewWindowResponse, PermissionKind, PermissionResponse, WebviewBuilder},
};

use super::{
    config::{PARKED, SAFARI_UA},
    types::{Rect, Seat, WebError},
    validation::{allowed_navigation, mic_allowed},
};

/// What the ask loop needs from the app window; implemented by [`AppHandle`] so the loop does not
/// carry the runtime type (the driver reaches it through a global).
pub(super) trait Backend: Send + Sync {
    fn seat_exists(&self, id: &str) -> bool;
    /// Creates the seat's webview. `visible: false` parks it off-screen and hides it.
    fn create_seat(&self, seat: &Seat, init: &str, rect: Rect, visible: bool) -> Result<(), WebError>;
    fn place_seat(&self, id: &str, rect: Rect, focus: bool) -> Result<(), WebError>;
    fn hide_seat(&self, id: &str) -> Result<(), WebError>;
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
    let mut builder = WebviewBuilder::new(name, WebviewUrl::External(url))
        .initialization_script(init)
        .focused(visible)
        .on_navigation(allowed_navigation)
        // Mic for ChatGPT's voice mode only; never the camera, nothing else (machine#183).
        .on_permission_request(|webview, kind| match kind {
            PermissionKind::Microphone if mic_allowed(webview.url().ok().as_ref()) => PermissionResponse::Allow,
            _ => PermissionResponse::Deny,
        })
        // A sign-in popup (`window.open`) loads in the webview itself, so the flow stays in one webview.
        .on_new_window(move |url, _features| {
            if allowed_navigation(&url)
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
        w.show().map_err(webview_err)?;
        if focus {
            w.set_focus().map_err(webview_err)?;
        }
        Ok(())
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
