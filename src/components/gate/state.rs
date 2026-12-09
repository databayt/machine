use std::{
    path::PathBuf,
    sync::{LazyLock, Mutex, PoisonError, atomic::{AtomicBool, Ordering}},
    time::Duration,
};

use super::{config::{DEBOUNCE, INTERVAL}, ledger, pool::Index, sync, types::GateError, vocab};
use crate::{network::api::{ApiError, HttpApi}, pack::{self, station}};

/// A record or a finish asks for an upload; the loop answers after [`DEBOUNCE`].
pub(super) static KICK: LazyLock<tokio::sync::Notify> = LazyLock::new(tokio::sync::Notify::new);

/// One upload at a time: the timer and a kick never overlap.
static RUNNING: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(|| tokio::sync::Mutex::new(()));

/// The pool index, built lazily and rebuilt after the ledger changed.
static INDEX: Mutex<Option<Index>> = Mutex::new(None);

pub(super) static DIRTY: AtomicBool = AtomicBool::new(true);

/// Runs blocking disk work (ledger, vocabulary, the index build) off the async workers.
pub(super) async fn off_thread<T: Send + 'static>(f: impl FnOnce() -> Result<T, GateError> + Send + 'static) -> Result<T, GateError> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| GateError::Io(e.to_string()))?
}

pub(super) fn machine() -> Result<PathBuf, GateError> {
    pack::machine_dir().map_err(|e| GateError::Io(e.to_string()))
}

pub(super) fn login() -> String {
    crate::settings::load().map(|s| s.login).unwrap_or_default()
}

pub(super) fn with_index<T>(f: impl FnOnce(&Index) -> T) -> Result<T, GateError> {
    let machine = machine()?;
    let mut slot = INDEX.lock().unwrap_or_else(PoisonError::into_inner);
    if slot.is_none() || DIRTY.swap(false, Ordering::SeqCst) {
        let ledger = ledger::load(&ledger::path_in(&machine));
        *slot = Some(Index::build(&ledger, &vocab::cached(&vocab::path_beside(&machine))));
    }
    Ok(f(slot.as_ref().unwrap_or(&Index::default())))
}

async fn upload_now() -> Result<sync::Report, GateError> {
    let _one_at_a_time = RUNNING.lock().await;
    let login = login();
    // The hub recomputes the hash with the token's login: with no login nothing could ever match.
    if login.is_empty() {
        return Ok(sync::Report::default());
    }
    let api = HttpApi::from_process()?;
    let cutoff = station::iso_utc_ms(station::now_ms().saturating_sub(sync::PENDING_GRACE_SECS * 1000));
    sync::run(&api, &ledger::path_in(&machine()?), &login, &cutoff).await
}

pub(super) async fn background() {
    tokio::time::sleep(Duration::from_secs(12)).await;
    loop {
        match upload_now().await {
            Ok(r) if r.sent > 0 => tracing::debug!("gate: sent {}, accepted {}, rejected {}", r.sent, r.accepted, r.rejected),
            Ok(_) => {}
            Err(GateError::Api(ApiError::NoToken)) => tracing::debug!("no machine token yet; prompts not uploaded"),
            Err(e) => tracing::warn!("gate upload failed: {e}"),
        }
        tokio::select! {
            () = tokio::time::sleep(INTERVAL) => {}
            () = KICK.notified() => tokio::time::sleep(DEBOUNCE).await,
        }
    }
}
