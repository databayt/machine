//! reports — the report judge. Reports filed from the hogwarts "Report an issue" dialog become GitHub issues labelled `report`;
//! this reads the new ones, has the 2B on this computer and Haiku on kun's server label each, and applies one pure rule
//! (`judge::combine`): take, reject, support, or hold for a person.
//!
//! It runs only on a computer where `~/kun/.claude/reports.json` exists and says `enabled`, so one app judges and the teammates'
//! apps never race it. With the `auto_*` switches off (shadow) a verdict goes to the local log only and GitHub is untouched; the
//! held reports then wait on the Needs screen, where a person takes or rejects them with a button (`actions`).
//!
//! Layout: `config` the switch · `parse` the issue body · `classify` the two models · `judge` the verdict · `act` the GitHub
//! plans · `tick` the loop body · `log` the local log · `queries` the held rows · `actions` the commands.

pub mod act;
mod actions;
pub mod classify;
pub mod config;
pub mod judge;
pub mod github;
pub mod log;
pub mod notify;
pub mod parse;
pub mod queries;
pub mod tick;
pub mod types;

use std::time::Duration;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

pub use queries::held;

/// A while after the app is up, so the judge never competes with the start.
const FIRST_AFTER: Duration = Duration::from_secs(90);

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("reports")
        .invoke_handler(actions::handler())
        .setup(|_app, _api| {
            tauri::async_runtime::spawn(async {
                tokio::time::sleep(FIRST_AFTER).await;
                loop {
                    // Read every round, so switching the judge on or off needs no restart.
                    let wait = if let Some((cfg, log)) = config::load() {
                        tick::tick(&cfg, &log).await;
                        cfg.every_minutes()
                    } else {
                        10
                    };
                    tokio::time::sleep(Duration::from_secs(wait * 60)).await;
                }
            });
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
