//! The live unseen count: while a window holds a lease, the count is read every ten minutes (the old fallback poll; new
//! mail itself still arrives as `mail:new`) and `unread://live` carries it when it changed (see `ttl::live`).

use std::time::Duration;

use tauri::{AppHandle, Runtime};

use super::{imap::RealImap, service};
use crate::{profile::OsStore, ttl::live::live};

const EVERY: Duration = Duration::from_mins(10);
/// 2.5 intervals: one missed renewal is forgiven.
const LEASE: Duration = Duration::from_mins(25);

/// Grants or renews the lease (`on`), or ends it.
pub(super) fn set<R: Runtime>(app: &AppHandle<R>, on: bool) {
    if !on {
        live().stop("unread");
        return;
    }
    live().watch_app(app, "unread", EVERY, LEASE, || async { serde_json::to_value(service::unread(&OsStore, &RealImap).await).ok() });
}
