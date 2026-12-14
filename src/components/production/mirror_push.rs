//! Sends the film mirror (`mirror.rs`) to kun on the heartbeat's tick (`network::pass`), and once after start (the first tick).
//! A push is made only when the content differs from the last one kun accepted (kept in memory: a restart sends once). Any
//! failure is logged at debug level and shown to nobody; the next tick tries again, except after a 404 (kun has no such
//! route yet): then nothing is tried for an hour.

use std::{sync::LazyLock, sync::Mutex, sync::PoisonError, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};

use crate::network::{
    api::{Api, ApiError, HttpApi},
    iso_from_unix,
};

const PATH: &str = "/api/machine/films";
/// How long a 404 silences the push.
const HOLD_404: Duration = Duration::from_hours(1);

#[derive(Default)]
struct State {
    last: Option<String>,
    hold_until: Option<Instant>,
}

static STATE: LazyLock<Mutex<State>> = LazyLock::new(|| Mutex::new(State::default()));
/// One push at a time: a tick that finds one running does nothing.
static RUNNING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// How long to stay quiet after kun's answer: an hour on a 404, else none (the next tick is the retry).
#[must_use]
pub(super) fn hold_after(e: &ApiError) -> Option<Duration> {
    matches!(e, ApiError::Status { status: 404, .. }).then_some(HOLD_404)
}

/// One tick: build, compare, send. Never fails loudly.
pub async fn push() {
    let Ok(_one) = RUNNING.try_lock() else { return };
    if STATE.lock().unwrap_or_else(PoisonError::into_inner).hold_until.is_some_and(|t| Instant::now() < t) {
        return;
    }
    let Ok(ledger) = super::ledger::load("").await else { return };
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    let Some((hash, body)) = super::mirror::body(&ledger.raw, ledger.gates.as_ref(), &iso_from_unix(secs)) else { return };
    if STATE.lock().unwrap_or_else(PoisonError::into_inner).last.as_deref() == Some(hash.as_str()) {
        return;
    }
    let sent = match HttpApi::from_process() {
        Ok(api) => api.post(PATH, body).await.map(|_| ()),
        Err(e) => Err(e),
    };
    let mut state = STATE.lock().unwrap_or_else(PoisonError::into_inner);
    match sent {
        Ok(()) => {
            state.last = Some(hash);
            tracing::debug!("films: the mirror was sent");
        }
        Err(e) => {
            state.hold_until = hold_after(&e).map(|d| Instant::now() + d);
            tracing::debug!("films: the mirror was not sent ({e})");
        }
    }
}
