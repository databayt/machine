use super::{
    config::FETCH_EVERY,
    model::TasksView,
    queries::gather_facts_with,
    readiness::Facts,
    types::TaskError,
};
use crate::network::host::RealHost;

/// The machine's facts, 60 s TTL. Concurrent callers share one gathering. `start`, `release`, `done`,
/// `post_receipt` and `submit_work` drop it ([`forget_facts`]); `start` also bypasses it to re-check.
static FACTS: crate::ttl::Ttl<(), Facts> = crate::ttl::Ttl::new(std::time::Duration::from_mins(1));

/// The last `tasks` answer per department (one slot): 10 s in memory, and on disk so a launch shows
/// the last run's board at once while a fresh one is built behind it (`tasks://fresh`).
pub(super) static VIEW: crate::ttl::swr::Swr<String, TasksView> =
    crate::ttl::swr::Swr::new("tasks", std::time::Duration::from_secs(10));

/// When the clones were last fetched. The background pass fetches at most once in [`FETCH_EVERY`].
static LAST_FETCH: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);

fn mark_fetched() {
    *LAST_FETCH.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = Some(std::time::Instant::now());
}

/// True (and the clock restarts) when the clones have not been fetched for [`FETCH_EVERY`].
fn fetch_due() -> bool {
    let mut last = LAST_FETCH.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let due = last.is_none_or(|at| at.elapsed() >= FETCH_EVERY);
    if due {
        *last = Some(std::time::Instant::now());
    }
    due
}

pub(super) fn forget_facts() {
    FACTS.invalidate();
    VIEW.invalidate();
}

/// The facts for a request: local git state only, so it never waits on the network. `refresh` (the
/// gate's re-check in `start`) is the one caller that fetches, since `behind:<repo>` must be the
/// remote's truth at that moment.
pub(super) async fn facts_now(refresh: bool) -> Result<Facts, TaskError> {
    tokio::task::spawn_blocking(move || {
        FACTS.get_or_compute(&(), refresh, || {
            if refresh {
                mark_fetched();
            }
            gather_facts_with(&RealHost, refresh)
        })
    })
    .await
    .map_err(|e| TaskError::Local(e.to_string()))
}

/// The facts for the pass behind a stale answer: fetches the clones (when [`FETCH_EVERY`] has passed)
/// beside the requests, without holding the cache's gate, then offers the result to the cache.
pub(super) async fn facts_behind() -> Result<Facts, TaskError> {
    if !fetch_due() {
        return facts_now(false).await;
    }
    tokio::task::spawn_blocking(|| {
        let generation = FACTS.generation();
        let facts = gather_facts_with(&RealHost, true);
        FACTS.put_if(generation, &(), facts.clone());
        facts
    })
    .await
    .map_err(|e| TaskError::Local(e.to_string()))
}
