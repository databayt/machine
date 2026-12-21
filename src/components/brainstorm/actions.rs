use tauri::{
    AppHandle, Manager, Position, Runtime, Size, WebviewUrl,
    ipc::{Channel, Invoke},
    webview::{NewWindowResponse, WebviewBuilder},
};

use super::{
    account::{note_account, note_ready},
    ask::{ask_error, ask_events},
    back::{seat_away, start_over, step_back},
    backend::{Backend, logical, page_label, webview_err},
    eval::{ensure, eval_value},
    queries::{adapters_dir, load_index, read_adapter, adapter_text},
    scripts::{status_from, status_script, transcript_script},
    signin::signin,
    state::{is_visible, state},
    types::{Rect, SeatInfo, SeatList, SeatStatus, SigninResult, Turn, WebError},
    validation::{page_url_ok, parse_page_url, valid_page_id, valid_seat_id},
};
use crate::driver::Event;

/// `web_seats` — kun's seats and which are open here.
#[tauri::command]
async fn web_seats<R: Runtime>(app: AppHandle<R>) -> SeatList {
    let dir = adapters_dir(&crate::engine::kun_dir());
    match load_index(&dir) {
        Ok(rows) => SeatList {
            seats: rows
                .into_iter()
                .map(|s| SeatInfo { open: app.seat_exists(&s.id), adapter: read_adapter(&dir, &s.id).is_some(), id: s.id, name: s.name, url: s.url })
                .collect(),
            missing: false,
        },
        Err(_) => SeatList { seats: Vec::new(), missing: true },
    }
}

/// `web_open` — shows the seat over `rect` (creating it, signed-in state restored, on first use) and hides the others.
/// Calling it again with a new `rect` moves and resizes it.
#[tauri::command]
async fn web_open<R: Runtime>(app: AppHandle<R>, id: String, rect: Rect) -> Result<(), WebError> {
    let shown = open_seat(&app, &id, rect);
    if let Err(e) = &shown {
        tracing::warn!("web_open {id}: {e}");
    }
    shown
}

fn open_seat<R: Runtime>(app: &AppHandle<R>, id: &str, rect: Rect) -> Result<(), WebError> {
    let id = id.to_owned();
    if !valid_seat_id(&id) {
        return Err(WebError::UnknownSeat(id));
    }
    for other in app.webviews().keys().filter_map(|n| n.strip_prefix("web-")).filter(|n| *n != id) {
        let _ = app.hide_seat(other);
    }
    let focus = !is_visible(&id);
    ensure(app, &id, Some(rect))?;
    app.place_seat(&id, rect, focus)?;
    state().visible = Some(id);
    Ok(())
}

/// `web_hide` — the Brainstorm page left (or a menu is over it): every seat disappears, none is closed.
#[tauri::command]
async fn web_hide<R: Runtime>(app: AppHandle<R>) {
    state().visible = None;
    app.hide_all_seats();
}

/// `web_close` — destroys the seat's webview (the login stays on disk).
#[tauri::command]
async fn web_close<R: Runtime>(app: AppHandle<R>, id: String) -> Result<(), WebError> {
    if !valid_seat_id(&id) {
        return Err(WebError::UnknownSeat(id));
    }
    app.close_seat(&id);
    let mut s = state();
    if s.visible.as_deref() == Some(id.as_str()) {
        s.visible = None;
    }
    Ok(())
}

/// `web_status` — what the adapter says about the open seat.
#[tauri::command]
async fn web_status<R: Runtime>(app: AppHandle<R>, id: String) -> Result<SeatStatus, WebError> {
    if !valid_seat_id(&id) {
        return Err(WebError::UnknownSeat(id));
    }
    if !app.seat_exists(&id) {
        return Err(WebError::NotOpen(id));
    }
    let v = eval_value(&app, &id, status_script(&adapter_text(&id))).await?;
    let mut status = status_from(&v);
    status.away = seat_away(&id, status.url.as_deref());
    tracing::debug!("web_status {id}: {status:?}");
    if status.adapter {
        note_account(&id);
        note_ready(&id, &status);
    }
    Ok(status)
}

/// `web_transcript` — the conversation on the page, oldest turn first.
#[tauri::command]
async fn web_transcript<R: Runtime>(app: AppHandle<R>, id: String) -> Result<Vec<Turn>, WebError> {
    if !valid_seat_id(&id) {
        return Err(WebError::UnknownSeat(id));
    }
    if !app.seat_exists(&id) {
        return Err(WebError::NotOpen(id));
    }
    let v = eval_value(&app, &id, transcript_script(&adapter_text(&id))).await?;
    if v["adapter"] == false {
        return Err(WebError::NoAdapter(id));
    }
    if let Some(e) = v["error"].as_str() {
        return Err(WebError::Page(e.to_owned()));
    }
    Ok(serde_json::from_value(v["turns"].clone()).unwrap_or_default())
}

/// `web_ask` — sends a prompt to the seat and streams the same events a driver does
/// (`tool`, then `text` and `done`, or `error`). Failures arrive as an `error` event, not a rejection.
#[tauri::command]
async fn web_ask<R: Runtime>(app: AppHandle<R>, id: String, prompt: String, channel: Channel<Event>) {
    let mut emit = |e: Event| {
        let _ = channel.send(e);
    };
    if !valid_seat_id(&id) {
        emit(ask_error(&WebError::UnknownSeat(id)));
        return;
    }
    ask_events(&app, &id, &prompt, &mut emit).await;
}

/// `web_signin` — signs the seat in from the Keychain (off-screen, one seat at a time). Never rejects: the result says
/// `signed-in`, or why a person has to sign in by hand (`no-keychain`, `captcha`, `restricted`, …). No secret is returned.
#[tauri::command]
async fn web_signin<R: Runtime>(app: AppHandle<R>, id: String) -> SigninResult {
    signin(&app, &id).await
}

/// `web_back` — one page back while the seat is inside a sign-in. False when there is none: the page then leaves the seat.
#[tauri::command]
async fn web_back<R: Runtime>(app: AppHandle<R>, id: String) -> Result<bool, WebError> {
    if !valid_seat_id(&id) {
        return Err(WebError::UnknownSeat(id));
    }
    step_back(&app, &id).await
}

/// `web_start_over` — the seat's own first page again, out of a sign-in that is stuck.
#[tauri::command]
async fn web_start_over<R: Runtime>(app: AppHandle<R>, id: String) -> Result<(), WebError> {
    if !valid_seat_id(&id) {
        return Err(WebError::UnknownSeat(id));
    }
    start_over(&app, &id)
}

/// `web_page` — shows an in-app page (Help, Mathematics: kun.databayt.org only) over `rect` and hides the seats.
/// No adapter, no polling; a link to anywhere else opens in the system browser. Call again to move or resize it.
#[tauri::command]
async fn web_page<R: Runtime>(app: AppHandle<R>, id: String, url: String, rect: Rect) -> Result<(), WebError> {
    if !valid_page_id(&id) {
        return Err(WebError::UnknownSeat(id));
    }
    let url = parse_page_url(&url)?;
    let name = page_label(&id);
    for (other, w) in app.webviews() {
        if other.starts_with("web-") && other != name {
            let _ = w.hide();
        }
    }
    state().visible = None;
    let (pos, size) = logical(rect);
    if app.get_webview(&name).is_none() {
        let window = app.get_window("main").ok_or(WebError::NoWindow)?;
        let handle = app.clone();
        let nav_label = name.clone();
        let builder = WebviewBuilder::new(&name, WebviewUrl::External(url))
            // The in-app kun pages need no mic or camera: refuse every request (WKWebView grants them with no handler).
            .on_permission_request(|_webview, _kind| tauri::webview::PermissionResponse::Deny)
            .on_navigation(|to| {
                // The page's own blank frames stay; kun.databayt.org stays; anything else goes to the browser.
                if page_url_ok(to) || to.scheme() == "about" {
                    return true;
                }
                let _ = crate::model::providers::open_url(to.as_str());
                false
            })
            .on_new_window(move |to, _features| {
                if page_url_ok(&to) {
                    if let Some(w) = handle.get_webview(&nav_label) {
                        let _ = w.navigate(to);
                    }
                } else {
                    let _ = crate::model::providers::open_url(to.as_str());
                }
                NewWindowResponse::Deny
            });
        window.add_child(builder, pos, size).map_err(webview_err)?;
    }
    let w = app.get_webview(&name).ok_or(WebError::NotOpen(id))?;
    w.set_bounds(tauri::Rect { position: Position::Logical(pos), size: Size::Logical(size) }).map_err(webview_err)?;
    w.show().map_err(webview_err)
}

/// `web_open_external` — opens an http(s) address in the system browser.
#[tauri::command]
async fn web_open_external(url: String) -> Result<(), WebError> {
    crate::model::providers::open_url(&url).map_err(WebError::Page)
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![web_seats, web_open, web_hide, web_close, web_status, web_transcript, web_ask, web_signin, web_back, web_start_over, web_page, web_open_external, super::thread_cmd::seat_threads, super::thread_cmd::seat_thread, super::voice_cmd::web_voice_start, super::voice_cmd::web_voice_progress, super::voice_cmd::web_voice_state, super::voice_cmd::web_voice_mute, super::voice_cmd::web_voice_end]
}
