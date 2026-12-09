use std::sync::{Mutex, PoisonError};

use serde_json::Value;
use tokio::sync::oneshot;

use super::{
    backend::Backend,
    config::{EVAL_TIMEOUT, PARKED},
    queries::{adapters_dir, find_seat, read_adapter},
    scripts::{decode_result, init_script},
    types::{Rect, WebError},
};

pub(super) async fn eval_value(b: &dyn Backend, id: &str, js: String) -> Result<Value, WebError> {
    eval_via(|done| b.eval_seat(id, js, done)).await
}

/// Starts an evaluation with `start` (which hands the page's answer to the callback) and decodes the answer.
pub(super) async fn eval_via(start: impl FnOnce(Box<dyn Fn(String) + Send>) -> Result<(), WebError>) -> Result<Value, WebError> {
    let (tx, rx) = oneshot::channel::<String>();
    let tx = Mutex::new(Some(tx));
    start(Box::new(move |raw| {
        if let Some(tx) = tx.lock().unwrap_or_else(PoisonError::into_inner).take() {
            let _ = tx.send(raw);
        }
    }))?;
    let raw = tokio::time::timeout(EVAL_TIMEOUT, rx)
        .await
        .map_err(|_| WebError::Timeout)?
        .map_err(|_| WebError::Gone)?;
    decode_result(&raw)
}

/// Makes sure the seat's webview exists. A new one is created parked and hidden unless `show` is given.
pub(super) fn ensure(b: &dyn Backend, id: &str, show: Option<Rect>) -> Result<(), WebError> {
    if b.seat_exists(id) {
        return Ok(());
    }
    if b.config_page_open(id) {
        return Err(WebError::Page(format!("{id} is being set up: finish or close its setup page first")));
    }
    let dir = adapters_dir(&crate::engine::kun_dir());
    let seat = find_seat(&dir, id)?;
    let init = init_script(&read_adapter(&dir, id).unwrap_or_default());
    b.create_seat(&seat, &init, show.unwrap_or(PARKED), show.is_some())
}
