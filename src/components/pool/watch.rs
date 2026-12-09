//! The live pool: while a window holds a lease, my jobs and the donor state are read again on the page's old interval and
//! `pool://live` carries `{ jobs, status }` when they changed (see `ttl::live`). The page's interval was 30 s, and 5 s while a job
//! of mine moved or the donor ran; so there are two loops over the same read, both sending to the one event: the slow one is
//! always leased, the fast one only while something moves.

use std::time::Duration;

use serde_json::json;
use tauri::{AppHandle, Emitter as _, Runtime};

use super::actions::{pool_jobs, pool_status};
use crate::ttl::live::live;

/// The slow loop's interval and the fast one's.
const SLOW: Duration = Duration::from_secs(30);
const FAST: Duration = Duration::from_secs(5);

/// Grants or renews the lease (`on`), or ends it. `fast` picks the 5 s loop. The lease is 2.5 intervals.
pub(super) fn set<R: Runtime>(app: &AppHandle<R>, on: bool, fast: bool) {
    let (name, every) = if fast { ("pool-fast", FAST) } else { ("pool", SLOW) };
    if !on {
        return live().stop(name);
    }
    let app = app.clone();
    live().watch(
        name,
        every,
        every.mul_f32(2.5),
        move |v| drop(app.emit("pool://live", v)),
        || async { Some(json!({ "jobs": pool_jobs().await.ok(), "status": pool_status().await })) },
    );
}
