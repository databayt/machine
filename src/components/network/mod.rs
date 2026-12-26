//! network — this machine's link to kun.databayt.org: health check, self-heal, heartbeat.
//!
//! Machines never talk to each other; every machine talks to kun and GitHub. Every 10 minutes
//! (and at launch) the machine checks itself, fixes what is safe to fix (see `health.rs`), tells
//! kun in a heartbeat, and emits two events to the page: `network:health` (the report) and
//! `network:unread` (how many messages wait). No OS notification yet: that needs the notification
//! plugin registered in the shell, so for now the page decides what to show.
//!
//! The token is one bearer secret per kun login in the OS credential store; it never reaches JS.

pub mod api;
pub mod health;
pub mod host;
pub mod model;
pub mod picture;
pub mod register;
pub mod report;
pub mod requests;
pub mod resources;
pub mod token;

mod actions;
mod clock;
mod config;
mod cycle;
mod gather;
pub mod loops;
mod parse_mac;
mod parse_win;
mod pass;
mod probe;
mod queries;
mod real_host;
mod repos;
mod resource_types;
mod speed;
mod types;
mod validation;
mod watch;

pub use clock::iso_from_unix;
pub use cycle::sync_once;
pub use queries::{send_with, team_path, team_with};
pub use types::{Cycle, NetError};
pub use validation::valid_task_id;

use pass::{EMIT, background};
use tauri::{
    Emitter, Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("network")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            let handle = app.clone();
            let _ = EMIT.set(Box::new(move |event, payload| {
                if let Err(e) = handle.emit(event, payload) {
                    tracing::debug!("could not emit {event}: {e}");
                }
            }));
            tauri::async_runtime::spawn(background());
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
