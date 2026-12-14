//! Waking kun before a turn needs it (machine#218, kun#469). One person's turns are spread over six or more instances of
//! kun's Worker, and each is slow the first time it is used: about a second passes before the route's first line runs. So
//! the opening turns of a conversation each met a cold one and waited over two seconds for a first word. A conversation
//! now sends a wave of requests at once when it starts, and again while it stays open, so the instances are running
//! before a turn meets them. A wake is a `GET` on the talk route itself: it loads the route, carries no words, and bills
//! nothing. A kun with no `GET` there answers 405, which wakes the instance just the same.

use std::{
    future::Future,
    sync::{
        Arc,
        atomic::{AtomicU32, Ordering},
    },
    time::Duration,
};

use tokio::time::Instant;

use super::{PATH, api};
use crate::network::api::{Api, ApiError};

/// Requests in one wave. Measured: of eight sent after a quiet spell four met a cold instance, and of the next eight
/// two more did; the turns that followed met none.
const WAVE: usize = 12;
/// An open conversation wakes kun again this often: measured, half the instances were cold again after three quiet minutes.
const EVERY: Duration = Duration::from_mins(1);
/// How often the loop looks whether its conversation is still the live one.
const LOOK: Duration = Duration::from_secs(1);

/// One wave: `WAVE` requests at once. How many got an answer of any status from kun (a 405 means the instance ran).
async fn wave() -> usize {
    let Ok(api) = api() else { return 0 };
    let mut set = tokio::task::JoinSet::new();
    for _ in 0..WAVE {
        set.spawn(async move { Api::get(api, PATH).await });
    }
    let mut answered = 0;
    while let Some(done) = set.join_next().await {
        answered += usize::from(matches!(done, Ok(Ok(_) | Err(ApiError::Status { .. }))));
    }
    answered
}

/// Runs `wake` now and then every `every`, for as long as `session` is the live conversation.
async fn run<F, Fut>(session: u32, active: Arc<AtomicU32>, every: Duration, look: Duration, mut wake: F)
where
    F: FnMut() -> Fut,
    Fut: Future<Output = ()>,
{
    let mut due = Instant::now();
    while active.load(Ordering::Acquire) == session {
        if Instant::now() >= due {
            wake().await;
            due = Instant::now() + every;
        }
        tokio::time::sleep(look).await;
    }
}

/// Wakes kun now, and again every minute while `session` is still the live conversation. Fire and forget: a wave
/// that fails only means nothing was woken.
pub(in crate::voice) fn keep(session: u32, active: Arc<AtomicU32>) {
    tauri::async_runtime::spawn(run(session, active, EVERY, LOOK, || async {
        let t = std::time::Instant::now();
        let answered = wave().await;
        tracing::debug!("talk: woke kun, {answered} of {WAVE} answered in {} ms", t.elapsed().as_millis());
    }));
}

#[cfg(test)]
#[path = "talk_wake_test.rs"]
mod tests;
