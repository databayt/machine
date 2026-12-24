//! orderchain — runs the closed loop of a department that a repository brings (Studio, from sajiyah's clone).
//!
//! The clone holds every rule: its `scripts/loop.mjs` says the one next thing to do, checks what comes back and stops after two
//! failed tries. This feature only does the work and hands it back: a question to Claude on the person's own plan, a pack of
//! pictures on their `ChatGPT` seat, or a render the clone does itself. A yes is always a person's click, and nothing here publishes.
//!
//! `drive.rs` is the worker (one run at a time in the app), `queue.rs` the runs that came by another door, `runner.rs` the script's checked call, `actions.rs` the commands. Words
//! and drafts come from the clone at run time and are never copied into this repository.

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

mod actions;
mod drive;
mod queue;
mod runner;
mod types;
mod validation;

pub use types::{Now, Want};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("orderchain")
        .invoke_handler(actions::handler())
        .setup(|_app, _api| {
            tauri::async_runtime::spawn(queue::watch());
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "drive_test.rs"]
mod drive_tests;
#[cfg(test)]
#[path = "queue_test.rs"]
mod queue_tests;
#[cfg(test)]
#[path = "validation_test.rs"]
mod validation_tests;
