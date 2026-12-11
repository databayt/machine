use std::sync::Arc;

use super::{
    api::{self, Api},
    health,
    host::Host,
    model::{Heartbeat, HeartbeatResponse},
    types::{Cycle, NetError},
};

/// One full pass: check and heal (blocking work on a thread), then the heartbeat.
///
/// # Errors
/// `Err(NetError::Join)` when the check thread panicked. A failed heartbeat is in `Cycle::unread`.
pub async fn sync_once<H: Host + 'static>(
    host: &Arc<H>,
    api: &impl Api,
    now: &str,
) -> Result<Cycle, NetError> {
    let (h, now_owned) = (Arc::clone(host), now.to_owned());
    let report = tokio::task::spawn_blocking(move || health::run_cycle(&*h, &now_owned))
        .await
        .map_err(|_| NetError::Join)?;
    let (h, repos_report) = (Arc::clone(host), report.clone());
    let (repos, current_task, os, readiness, resources, share) = tokio::task::spawn_blocking(move || {
        (h.fetch_repos(), h.current_task(), std::env::consts::OS, h.readiness(), h.resources(), h.share())
    })
    .await
    .map_err(|_| NetError::Join)?;
    let (update_state, update_error) = crate::health::beat();
    let beat = Heartbeat {
        app_version: env!("CARGO_PKG_VERSION").to_owned(),
        update_state,
        update_error,
        os: os.to_owned(),
        health: repos_report,
        repos,
        current_task,
        readiness,
        resources,
        share,
    };
    let sent = std::time::Instant::now();
    let unread = api::post_json::<HeartbeatResponse>(api, "/api/machine/heartbeat", &beat)
        .await
        .map(|r| r.unread);
    let latency_ms = sent.elapsed().as_secs_f64() * 1000.0;
    Ok(Cycle { report, unread, latency_ms })
}
