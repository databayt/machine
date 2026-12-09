//! The live queue: while a window holds a lease, the drafts and the variants are read every 15 s (the Queue's old poll) and
//! `social-queue://live` carries both answers when they changed (see `ttl::live`). Either read failing sends nothing.

use std::time::Duration;

use serde_json::json;
use tauri::{AppHandle, Runtime};

use super::actions::{social_drafts, social_queue};
use crate::ttl::live::live;

const EVERY: Duration = Duration::from_secs(15);
/// 2.5 intervals, rounded up: one missed renewal is forgiven.
const LEASE: Duration = Duration::from_secs(38);

/// Grants or renews the lease (`on`), or ends it.
pub(super) fn set<R: Runtime>(app: &AppHandle<R>, on: bool) {
    if !on {
        return live().stop("social-queue");
    }
    live().watch_app(app, "social-queue", EVERY, LEASE, || async {
        let (drafts, queue) = (social_drafts().await.ok()?, social_queue(Some(true)).await.ok()?);
        Some(json!({ "drafts": drafts, "queue": queue }))
    });
}
