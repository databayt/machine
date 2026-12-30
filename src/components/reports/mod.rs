//! reports — the report judge. Reports filed from the hogwarts "Report an issue" dialog become GitHub issues labelled `report`;
//! this reads the new ones, has the 2B on this computer and Haiku on kun's server label each, and applies one pure rule
//! (`judge::combine`): take, reject, support, or hold for a person.
//!
//! It runs on EVERY registered computer. What it judges by (the switches, thresholds, repos and the `since` cutoff) and whether it
//! is paused come from the report service each minute (`GET /v1/loop`); a computer with the judge key talks to the service, any
//! other goes through kun's proxy with its machine token, and one whose department may not read reports stays quiet. Before it
//! judges a report it CLAIMS it in the service, so exactly one computer acts on each; a report opened before `since` is never
//! looked at. With the `auto_*` switches off (shadow) a verdict goes to the local log only and GitHub is untouched; the held
//! reports then wait on the Needs screen, where a person takes or rejects them with a button (`actions`).
//!
//! Two sources feed it: the report service (`service_repos`) and GitHub's own search (`github_repos`, at most every
//! `tick_minutes`). `Kun --reports-tick` runs the same tick with no app; a lock file keeps the two apart on one computer. The
//! board (Support, Reports) is built from the service queue, the loop's work, the log and the work files kun's fix scripts write.
//!
//! Layout: `config` the switch · `live` the loop read from the service · `parse` the issue body · `classify` the two models ·
//! `judge` the verdict · `hooks` the outside world of a tick · `act` the GitHub plans · `fix` the detached fix run and whether this
//! computer can fix · `tick` and `tick_service` the loop body · `log` the local log · `state` throttles · `lock` the cross-process
//! lock · `wire`, `service` and `service_loop` the report service · `overturn` the self-pause · `work` the work · `board`,
//! `board_types`, `board_data`, `detail` the board · `board_cmd` and `actions` the commands · `queries` the held rows · `cli` the
//! headless mode · `waiting` the opened-issue queue, read only.

pub mod act;
mod actions;
pub mod board;
mod board_cmd;
mod board_data;
pub mod board_types;
pub mod classify;
pub mod cli;
pub mod config;
pub mod detail;
pub mod fix;
pub mod judge;
pub mod github;
pub mod hooks;
pub mod live;
pub mod lock;
pub mod log;
pub mod notify;
pub mod open;
pub mod overturn;
pub mod parse;
pub mod queries;
pub mod service;
mod service_loop;
pub mod state;
pub mod tick;
pub mod tick_service;
pub mod types;
pub mod waiting;
pub mod wire;
pub mod work;

use std::time::Duration;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

pub use queries::held;

/// A while after the app is up, so the judge never competes with the start.
const FIRST_AFTER: Duration = Duration::from_secs(90);
/// The app's loop looks this often.
const EVERY: Duration = Duration::from_mins(1);

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("reports")
        .invoke_handler(actions::handler())
        .setup(|_app, _api| {
            if crate::chat::rehearsing() {
                return Ok(());
            }
            tauri::async_runtime::spawn(async {
                tokio::time::sleep(FIRST_AFTER).await;
                loop {
                    // Read every round, so switching the judge on or off needs no restart. The service is read each
                    // minute; GitHub's own search keeps to `tick_minutes` inside the tick.
                    let busy = crate::health::brief(); // a claimed report is finished before a silent update
                    tick::tick().await;
                    drop(busy);
                    tokio::time::sleep(EVERY).await;
                }
            });
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;

#[cfg(test)]
#[path = "board_test.rs"]
mod board_tests;

#[cfg(test)]
#[path = "loop_test.rs"]
mod loop_tests;

#[cfg(test)]
#[path = "fake_test.rs"]
mod fake;
