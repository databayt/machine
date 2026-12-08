use serde_json::Value;
use tauri::{AppHandle, Manager, Position, Runtime, Size};

use super::{
    backend::{Backend, create_child, logical, task_label, webview_err},
    config::PARKED,
    eval::eval_via,
    queries::known_seat_ids,
    seats,
    state::state,
    types::{Rect, TaskPage, WebError},
    validation::{allowed_navigation, valid_task_id},
    scripts::init_script,
};

/// Opens a task page's webview, parked and hidden, with its adapter as an initialization script.
///
/// # Errors
/// When the window is gone, the address is not https, or the webview cannot be made.
pub fn open_task<R: Runtime>(app: &AppHandle<R>, page: &TaskPage, adapter: &str) -> Result<(), WebError> {
    open_task_in(app, page, adapter, &format!("task-{}", page.id))
}

/// Whether a seat has an ask running.
#[must_use]
pub fn seat_busy(id: &str) -> bool {
    state().seats.get(id).is_some_and(|r| r.busy)
}

/// Opens a task page in the data store its id calls for: a `<seat>-config` task of a seat kun lists opens in
/// that seat's own store (the signed-in account), any other task in a store of its own. A config task is
/// refused while the seat has an ask running, and the seat's own webview is closed first so two webviews
/// never share one store; the seat comes back by itself on its next ask.
///
/// # Errors
/// [`WebError::Busy`] when the seat is mid-ask, or anything [`open_task_in`] refuses.
pub fn open_task_for<R: Runtime>(app: &AppHandle<R>, page: &TaskPage, adapter: &str) -> Result<(), WebError> {
    let known = known_seat_ids();
    let key = seats::task_store_key(&page.id, &known);
    if valid_task_id(&page.id) && app.get_webview(&task_label(&page.id)).is_none() && !key.starts_with("task-") {
        if seat_busy(&key) {
            return Err(WebError::Busy(key));
        }
        app.close_seat(&key);
        let mut s = state();
        if s.visible.as_deref() == Some(key.as_str()) {
            s.visible = None;
        }
    }
    open_task_in(app, page, adapter, &key)
}

/// [`open_task`] with the data-store key named: a seat id shares that seat's login, a `task-…` key is private to the page.
///
/// # Errors
/// When the window is gone, the address is not https, or the webview cannot be made.
pub fn open_task_in<R: Runtime>(app: &AppHandle<R>, page: &TaskPage, adapter: &str, store_key: &str) -> Result<(), WebError> {
    if !valid_task_id(&page.id) {
        return Err(WebError::UnknownSeat(page.id.clone()));
    }
    let name = task_label(&page.id);
    if app.get_webview(&name).is_some() {
        return Ok(());
    }
    let url: tauri::Url = page.url.parse().map_err(webview_err)?;
    if !allowed_navigation(&url) {
        return Err(WebError::BadPage);
    }
    create_child(app, &name, url, &init_script(adapter), store_key, PARKED, false)
}

/// Lays a task page over `rect` and gives it focus.
///
/// # Errors
/// When the task page is not open.
pub fn place_task<R: Runtime>(app: &AppHandle<R>, id: &str, rect: Rect) -> Result<(), WebError> {
    let w = app.get_webview(&task_label(id)).ok_or_else(|| WebError::NotOpen(id.to_owned()))?;
    let (pos, size) = logical(rect);
    w.set_bounds(tauri::Rect { position: Position::Logical(pos), size: Size::Logical(size) }).map_err(webview_err)?;
    w.show().map_err(webview_err)?;
    w.set_focus().map_err(webview_err)
}

/// Hides a task page (it keeps running).
pub fn hide_task<R: Runtime>(app: &AppHandle<R>, id: &str) {
    if let Some(w) = app.get_webview(&task_label(id)) {
        let _ = w.hide();
    }
}

/// Destroys a task page's webview; its login stays on disk.
pub fn close_task<R: Runtime>(app: &AppHandle<R>, id: &str) {
    if let Some(w) = app.get_webview(&task_label(id)) {
        let _ = w.close();
    }
}

/// Evaluates `js` in a task page and decodes its JSON answer.
///
/// # Errors
/// When the page is not open, does not answer in time, or answers something unreadable.
pub async fn eval_task<R: Runtime>(app: &AppHandle<R>, id: &str, js: String) -> Result<Value, WebError> {
    let w = app.get_webview(&task_label(id)).ok_or_else(|| WebError::NotOpen(id.to_owned()))?;
    eval_via(|done| w.eval_with_callback(js, done).map_err(webview_err)).await
}

/// Brings the app window forward (a person must act in a task page).
pub fn bring_to_front<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}
