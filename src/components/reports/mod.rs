//! reports — the report judge. Reports filed from the hogwarts "Report an issue" dialog become GitHub issues labelled `report`;
//! this reads the new ones, has the 2B on this computer and Haiku on kun's server label each, and applies one pure rule
//! (`judge::combine`): take, reject, support, or hold for a person.
//!
//! It runs only on a computer where `~/kun/.claude/reports.json` exists and says `enabled`, so one app judges and the teammates'
//! apps never race it. With the `auto_*` switches off (shadow) a verdict goes to the local log only and GitHub is untouched; the
//! held reports then wait on the Needs screen, where a person takes or rejects them with a button (`actions`).
//!
//! Two sources feed it: the shared report service (`service_repos`, read every minute with the judge key from the keychain) and
//! GitHub's own search (`repos`, at most every `tick_minutes`). `Kun --reports-tick` runs the same tick with no app; a lock file
//! and a pause file (`~/.claude/state/reports/`) keep the two apart and let a person stop the automatic verdicts. The board
//! (Support, Reports) is built from the service queue, the log and the work files kun's fix scripts write.
//!
//! Layout: `config` the switch · `parse` the issue body · `classify` the two models · `judge` the verdict · `act` the GitHub
//! plans · `fix` the detached fix run · `tick` and `tick_service` the loop body · `log` the local log · `state` pause, throttle ·
//! `lock` the cross-process lock · `wire` and `service` the report service · `work` the work files · `board`, `board_types`,
//! `board_data`, `detail` the board · `board_cmd` and `actions` the commands · `queries` the held rows · `cli` the headless mode.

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
pub mod lock;
pub mod log;
pub mod notify;
pub mod open;
pub mod overturn;
pub mod parse;
pub mod queries;
pub mod service;
pub mod state;
pub mod tick;
pub mod tick_service;
pub mod types;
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
            tauri::async_runtime::spawn(async {
                tokio::time::sleep(FIRST_AFTER).await;
                loop {
                    // Read every round, so switching the judge on or off needs no restart. The service is read each
                    // minute; GitHub's own search keeps to `tick_minutes` inside the tick.
                    if let Some((cfg, log)) = config::load() {
                        tick::tick(&cfg, &log).await;
                    }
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
