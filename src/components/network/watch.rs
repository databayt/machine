//! The live reads of the network screens: while a window holds a lease, Rust runs the screen's own read again on the page's old
//! interval and sends `<name>://live` only when the value changed (see `ttl::live`). The command that owns the read passes it in as
//! `compute`; a failed read sends nothing.

use std::{future::Future, time::Duration};

use serde_json::Value;
use tauri::{AppHandle, Runtime};

use crate::ttl::live::live;

/// The roster was read every 30 s by the Machines page, the inbox every minute by the lead's request cards.
const TEAM_EVERY: Duration = Duration::from_secs(30);
const TEAM_LEASE: Duration = Duration::from_secs(75);
const MESSAGES_EVERY: Duration = Duration::from_mins(1);
const MESSAGES_LEASE: Duration = Duration::from_secs(150);

/// The whole roster: `team://live`.
pub(super) fn roster<R, C, F>(app: &AppHandle<R>, on: bool, compute: C)
where
    R: Runtime,
    C: Fn() -> F + Send + 'static,
    F: Future<Output = Option<Value>> + Send + 'static,
{
    if !on {
        return live().stop("team");
    }
    live().watch_app(app, "team", TEAM_EVERY, TEAM_LEASE, compute);
}

/// The inbox: `messages://live`.
pub(super) fn inbox<R, C, F>(app: &AppHandle<R>, on: bool, compute: C)
where
    R: Runtime,
    C: Fn() -> F + Send + 'static,
    F: Future<Output = Option<Value>> + Send + 'static,
{
    if !on {
        return live().stop("messages");
    }
    live().watch_app(app, "messages", MESSAGES_EVERY, MESSAGES_LEASE, compute);
}
