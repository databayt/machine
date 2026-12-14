use std::{
    sync::{Arc, LazyLock, Mutex, OnceLock, PoisonError},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use super::{
    api::{ApiError, HttpApi},
    clock::now_iso,
    config::INTERVAL,
    cycle::sync_once,
    host::RealHost,
    model::HealthReport,
    queries::ROSTER,
    register,
    resources,
    token,
    types::NetError,
};

type Emit = Box<dyn Fn(&str, serde_json::Value) + Send + Sync>;

pub(super) static EMIT: OnceLock<Emit> = OnceLock::new();

pub(super) static LAST: LazyLock<Mutex<Option<HealthReport>>> = LazyLock::new(|| Mutex::new(None));

/// One check at a time: the timer and `check_now` never overlap.
static RUNNING: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(|| tokio::sync::Mutex::new(()));

pub(super) fn emit(event: &str, payload: serde_json::Value) {
    if let Some(f) = EMIT.get() {
        f(event, payload);
    }
}

/// Runs a pass against the real machine and publishes the result.
pub(super) async fn run_real() -> Result<HealthReport, NetError> {
    let _one_at_a_time = RUNNING.lock().await;
    let host = Arc::new(RealHost);
    let api = HttpApi::from_process()?;
    let unix = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
    resources::refresh_speed(unix, &now_iso()).await;
    // No token yet: register through GitHub first, so the first heartbeat is already known to kun.
    if matches!(token::load(), Ok(None)) {
        match register::register_real(&api).await {
            Ok(login) => {
                ROSTER.invalidate();
                tracing::info!("registered with kun as {login}");
            }
            Err(e) => tracing::debug!("not registered yet: {e}"),
        }
    }
    let cycle = sync_once(&host, &api, &now_iso()).await?;
    resources::note_heartbeat(cycle.unread.is_ok().then_some(cycle.latency_ms), cycle.unread.is_ok());
    match &cycle.unread {
        Ok(n) => emit("network:unread", serde_json::json!({ "count": n })),
        Err(ApiError::NoToken) => tracing::debug!("no machine token yet; heartbeat skipped"),
        Err(e) => tracing::warn!("heartbeat failed: {e}"),
    }
    // Online again: deliver the receipts saved while it was not (and at app start, the first pass).
    if cycle.unread.is_ok() {
        let left = crate::tasks::flush_outbox(&api).await;
        emit("tasks:receipts", serde_json::json!({ "count": left }));
        // The film mirror rides the same tick, off to the side: it never holds the health report back.
        tauri::async_runtime::spawn(crate::production::push_mirror());
    }
    *LAST.lock().unwrap_or_else(PoisonError::into_inner) = Some(cycle.report.clone());
    emit(
        "network:health",
        serde_json::to_value(&cycle.report).unwrap_or_default(),
    );
    Ok(cycle.report)
}

pub(super) async fn background() {
    // Let the window come up first; the first pass starts a moment after launch.
    tokio::time::sleep(Duration::from_secs(5)).await;
    let mut tick = tokio::time::interval(INTERVAL);
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    loop {
        tick.tick().await;
        if let Err(e) = run_real().await {
            tracing::warn!("health pass failed: {e}");
        }
    }
}
