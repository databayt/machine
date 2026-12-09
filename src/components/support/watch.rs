//! The live state: while a window holds a lease, the state is read every half minute and `support://live` carries it
//! whenever it changed (see `ttl::live`).

use std::time::Duration;

use tauri::{AppHandle, Runtime};

use super::actions::support_state;
use crate::ttl::live::live;

const EVERY: Duration = Duration::from_secs(30);
/// 2.5 intervals: one missed renewal is forgiven.
const LEASE: Duration = Duration::from_secs(75);

/// Grants or renews the lease (`on`), or ends it.
pub(super) fn set<R: Runtime>(app: &AppHandle<R>, on: bool) {
    if !on {
        live().stop("support");
        return;
    }
    live().watch_app(app, "support", EVERY, LEASE, || async {
        let state = tokio::task::spawn_blocking(support_state).await.ok()?;
        serde_json::to_value(state).ok()
    });
}
