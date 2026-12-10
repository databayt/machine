use std::{
    collections::HashMap,
    sync::{LazyLock, Mutex, PoisonError},
    time::Instant,
};

use super::{
    backend::Backend,
    eval::eval_value,
    queries::adapter_text,
    scripts::account_script,
    seats,
    state::backend,
    types::SeatStatus,
};

static ACCOUNT_AT: LazyLock<Mutex<HashMap<String, Instant>>> = LazyLock::new(Mutex::default);

/// Takes the seat's account-read slot: true at most once per [`seats::ACCOUNT_EVERY`].
fn take_account_slot(id: &str) -> bool {
    let now = Instant::now();
    let mut at = ACCOUNT_AT.lock().unwrap_or_else(PoisonError::into_inner);
    if !seats::account_due(at.get(id).copied(), now) {
        return false;
    }
    at.insert(id.to_owned(), now);
    true
}

/// Reads the seat's account, merges it into the cache file and re-checks the seat's readiness steps.
pub(super) async fn refresh_account(b: &dyn Backend, id: &str, adapter: &str) {
    let Ok(v) = eval_value(b, id, account_script(adapter)).await else { return };
    let Some(account) = seats::parse_account(&v) else { return };
    let account_in = account.signed_in;
    let Some(dir) = seats::cache_dir() else { return };
    let seat = id.to_owned();
    let now = crate::setup::iso_now();
    let wrote = tokio::task::spawn_blocking(move || {
        let prev = seats::read_cache(&dir, &seat);
        let changed = prev.as_ref().is_none_or(|p| p.signed_in != account.signed_in || p.plan != account.plan);
        seats::update(&dir, &seat, |prev| seats::merge_account(prev, &account, &now)).map(|_| changed)
    })
    .await;
    // The account file is the seat's own word on being signed in: the readiness list follows it at once.
    crate::chat::ready::note_signed_in(&crate::chat::ready::seat_target(id), account_in);
    match wrote {
        // Only a changed answer is worth another look at the steps: the page is asked every minute.
        Ok(Ok(true)) => crate::setup::recheck_seat(id),
        Ok(Ok(false)) => {}
        Ok(Err(e)) => tracing::warn!("seat cache {id}: {e}"),
        Err(e) => tracing::warn!("seat cache {id}: {e}"),
    }
}

/// What a page status says about the seat's readiness: a limit, a login wall, or a page that is ready. A page that is
/// still loading says nothing. Signing in on the Brainstorm page therefore makes the seat appear at once.
#[must_use]
pub fn status_state(st: &SeatStatus) -> Option<(crate::chat::ready::State, Option<String>)> {
    use crate::chat::ready::State;
    if !st.adapter {
        return None;
    }
    if let Some(limit) = &st.limit {
        Some((State::Limit, Some(limit.clone())))
    } else if st.needs_login {
        Some((State::Login, None))
    } else if st.ready {
        Some((State::Ready, None))
    } else {
        None
    }
}

pub(super) fn note_ready(id: &str, st: &SeatStatus) {
    if let Some((state, until)) = status_state(st) {
        crate::chat::ready::set(&crate::chat::ready::seat_target(id), state, until.as_deref());
    }
}

/// After a status that found the adapter: asks the account in the background, at most once a minute per
/// seat, so a poll or an ask never waits for it. Does nothing before the app window backend exists.
pub(super) fn note_account(id: &str) {
    let Ok(b) = backend() else { return };
    if !take_account_slot(id) {
        return;
    }
    let id = id.to_owned();
    tauri::async_runtime::spawn(async move {
        let adapter = adapter_text(&id);
        refresh_account(b.as_ref(), &id, &adapter).await;
    });
}
