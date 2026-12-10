use std::{
    sync::{LazyLock, OnceLock},
    time::Duration,
};

use super::{
    model::{NotesError, SyncReport},
    notes_dir, store, sync,
};
use crate::network::api::{ApiError, HttpApi};

/// How often the folder syncs while the app runs.
const INTERVAL: Duration = Duration::from_mins(1);
/// After a write or a delete, wait this long for more typing before syncing.
const DEBOUNCE: Duration = Duration::from_secs(3);


type Emit = Box<dyn Fn(&str, serde_json::Value) + Send + Sync>;

pub(super) static EMIT: OnceLock<Emit> = OnceLock::new();
/// A write or delete asks for a sync; the loop answers after [`DEBOUNCE`].
pub(super) static KICK: LazyLock<tokio::sync::Notify> = LazyLock::new(tokio::sync::Notify::new);
/// One sync at a time: the timer, a kick and `sync` never overlap.
static RUNNING: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(|| tokio::sync::Mutex::new(()));

fn emit(event: &str, payload: serde_json::Value) {
    if let Some(f) = EMIT.get() {
        f(event, payload);
    }
}

fn login() -> String {
    crate::settings::load().map(|s| s.login).unwrap_or_default()
}

pub(super) async fn run_real() -> Result<SyncReport, NotesError> {
    let _one_at_a_time = RUNNING.lock().await;
    let _busy = crate::health::busy();
    let dir = notes_dir()?;
    let api = HttpApi::from_process()?;
    let report = sync::run(&api, &dir, &login(), &store::now_iso()).await?;
    if report.changed_here() {
        emit("notes:changed", serde_json::to_value(&report).unwrap_or_default());
    }
    Ok(report)
}

pub(super) async fn background() {
    // Let the window come up first.
    tokio::time::sleep(Duration::from_secs(8)).await;
    loop {
        match run_real().await {
            Ok(_) => {}
            Err(NotesError::Api(ApiError::NoToken)) => {
                tracing::debug!("no machine token yet; notes not synced");
            }
            Err(e) => tracing::warn!("notes sync failed: {e}"),
        }
        tokio::select! {
            () = tokio::time::sleep(INTERVAL) => {}
            () = KICK.notified() => tokio::time::sleep(DEBOUNCE).await,
        }
    }
}
