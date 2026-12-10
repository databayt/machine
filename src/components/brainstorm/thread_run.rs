//! A threaded ask on a seat: bind the page to the thread's conversation before sending, save the exchange after.

use super::{
    ask::wait_ready,
    backend::Backend,
    config::NAV_SETTLE,
    eval::eval_value,
    scripts::{status_from, status_script},
    thread::{self, valid_thread_id},
    thread_url::{Nav, conversation_url, nav_plan},
    types::{Seat, ThreadAsk, WebError},
    validation::allowed_navigation,
};

/// The thread of one ask, once it is known to belong to this seat.
pub(super) struct Active {
    pub(super) id: String,
    pub(super) said: String,
    /// The conversation's address, when the seat has opened one for this thread.
    pub(super) url: Option<String>,
}

/// The thread an ask runs in: valid, and not another seat's. A thread saved for one seat is not carried to another.
pub(super) fn open(seat: &Seat, ask: Option<&ThreadAsk>) -> Option<Active> {
    let ask = ask.filter(|t| valid_thread_id(&t.id))?;
    let saved = thread::dir().ok().and_then(|d| thread::load_in(&d, &ask.id));
    if saved.as_ref().is_some_and(|t| t.seat != seat.id) {
        return None;
    }
    let url = saved.and_then(|t| t.url).and_then(|u| conversation_url(&seat.id, &u, &seat.url));
    Some(Active { id: ask.id.clone(), said: ask.said.clone(), url })
}

async fn current_url(b: &dyn Backend, id: &str, adapter: &str) -> Option<String> {
    eval_value(b, id, status_script(adapter)).await.ok().and_then(|v| status_from(&v).url)
}

/// Puts the seat on the thread's conversation (or a new one) and waits for it to be ready; nothing to do when it already is.
pub(super) async fn bind(b: &dyn Backend, seat: &Seat, adapter: &str, active: &Active) -> Result<(), WebError> {
    let current = current_url(b, &seat.id, adapter).await;
    let Nav::Go(url) = nav_plan(active.url.as_deref(), &seat.url, current.as_deref()) else { return Ok(()) };
    let target: tauri::Url = url.parse().map_err(|_| WebError::BadPage)?;
    if !allowed_navigation(&target) {
        return Err(WebError::BadPage);
    }
    b.navigate_seat(&seat.id, &url)?;
    tokio::time::sleep(NAV_SETTLE).await;
    wait_ready(b, &seat.id, adapter, &seat.name).await
}

/// Saves the exchange: the person's words and the answer, with the conversation's address when the page is on one.
/// A failure to save never fails the ask.
pub(super) async fn finish(b: &dyn Backend, seat: &Seat, adapter: &str, active: &Active, answer: &str) {
    let url = current_url(b, &seat.id, adapter).await.and_then(|u| conversation_url(&seat.id, &u, &seat.url)).or_else(|| active.url.clone());
    let saved = thread::dir().and_then(|d| {
        thread::append_in(&d, &active.id, &seat.id, url.as_deref(), &active.said, answer, crate::pack::station::now_ms()).map_err(|e| WebError::Page(e.to_string()))
    });
    if let Err(e) = saved {
        tracing::warn!("seat thread {}: not saved: {e}", active.id);
    }
}
