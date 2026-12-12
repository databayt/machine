//! jobs — every scheduled job databayt runs (launchd, hermes, GitHub Actions, Cloudflare crons), listed with its
//! health and operated from Settings. This side only asks kun's `jobs.mjs` to list, run, pause, resume and show a log.
//!
//! Safety, in one place:
//! - No shell: argv only, `node` found on the GUI-safe search dirs, a key is ONE argv element.
//! - The script's source is read first and nothing runs unless it carries the contract marker.
//! - A key is checked against a strict pattern AND against a fresh `list` before any action; the action must be one
//!   the row itself offers. The page names a key and a verb and nothing else.
//! - Unknown or failed falls to the safe side: an unreadable list offers nothing, an unknown state reads as unknown.

mod actions;
mod config;
mod queries;
mod types;
mod validation;

pub use actions::{act_with, log_with, reschedule_with, set_mode_with};
pub use config::{ACT_TIMEOUT, ACTIONS, LIST_TIMEOUT, LOG_DEFAULT, LOG_MAX, MARKER, SCRIPT, STATES};
pub use queries::{list_with, parse_list};
pub use types::{Job, JobList, JobsError};
pub use validation::{check_action, log_lines, mode_words, source_is_new, valid_key, valid_time};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("jobs").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
