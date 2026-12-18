use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{LazyLock, Mutex, PoisonError},
    time::Duration,
};

use super::{
    config::FALLBACK_ORDER,
    pool,
    types::{Brain, Proxy, RouteStatus},
};

/// The free routes that are ready. A route is ready when its program is installed and its key
/// saved. When the pool is usable (`pool_usable`: the ledger says it is ready and the gateway
/// answers) `OmniRoute` is first and ready on its key alone, since kun's service, not an
/// app-started child, is what answers. When it is not usable `OmniRoute` goes last, after NVIDIA
/// and `OpenRouter`, so a pool that cannot serve is the final resort. Pure.
#[must_use]
pub fn ready_fallbacks(routes: &[RouteStatus], pool_usable: bool) -> Vec<Brain> {
    let ready = |b: Brain, need_program: bool| routes.iter().any(|r| r.route == b && (r.installed || !need_program) && r.key_set);
    if pool_usable {
        let first = ready(Brain::OmniRoute, false).then_some(Brain::OmniRoute);
        first.into_iter().chain(FALLBACK_ORDER.into_iter().filter(|b| Some(*b) != first && ready(*b, true))).collect()
    } else {
        let (omni, rest): (Vec<Brain>, Vec<Brain>) =
            FALLBACK_ORDER.into_iter().filter(|b| ready(*b, true)).partition(|b| *b == Brain::OmniRoute);
        rest.into_iter().chain(omni).collect()
    }
}

/// Whether the token pool can serve a run right now: `harvest.json` says it is ready and the
/// gateway answers a probe. Blocking (one loopback probe).
#[must_use]
pub fn pool_usable() -> bool {
    let answers = Proxy::OmniRoute.spec(PathBuf::new()).is_up(Duration::from_millis(300));
    let loaded = pool::load_harvest(&pool::harvest_path());
    pool::usable(loaded.as_ref().map(|(h, _)| h), answers)
}

/// Sessions that fell back this app run: session id to the free route it is on, and until when (seconds since 1970; none
/// is for the rest of the session). Memory only; a new session always tries Claude first.
/// A session's free route, and until when.
type Held = (Brain, Option<i64>);
static FALLBACKS: LazyLock<Mutex<HashMap<String, Held>>> = LazyLock::new(Mutex::default);

fn now_secs() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| i64::try_from(d.as_secs()).unwrap_or(i64::MAX))
}

/// Remembers that `session` runs on `route` for the rest of the session.
pub fn fallback_set(session: &str, route: Brain) {
    FALLBACKS.lock().unwrap_or_else(PoisonError::into_inner).insert(session.to_owned(), (route, None));
}

/// Remembers that `session` runs on `route` until `until`; the next turn after that goes back to Claude.
pub fn fallback_until(session: &str, route: Brain, until: i64) {
    FALLBACKS.lock().unwrap_or_else(PoisonError::into_inner).insert(session.to_owned(), (route, Some(until)));
}

/// The route `session` fell back to, while it holds.
#[must_use]
pub fn fallback_get(session: &str) -> Option<Brain> {
    let mut all = FALLBACKS.lock().unwrap_or_else(PoisonError::into_inner);
    match all.get(session).copied() {
        Some((_, Some(until))) if until <= now_secs() => {
            all.remove(session);
            None
        }
        other => other.map(|(route, _)| route),
    }
}

/// Forgets a session's fallback: the person chose Claude.
pub fn fallback_clear(session: &str) {
    FALLBACKS.lock().unwrap_or_else(PoisonError::into_inner).remove(session);
}
