//! tasks — the task gate. A task is a GitHub issue; kun's API lists and claims them, this side
//! decides whether *this machine* may start one (`readiness.rs`) and gives the chat everything
//! the work needs: `TASK.md` in the working folder, and the required repos opened with the run.
//!
//! `start` re-checks the gate, claims on the server (atomic there), writes the seed and remembers
//! the held task for the heartbeat. Nothing is skipped silently: only the CEO closes an issue.

pub mod commits;
pub mod ghissues;
pub mod model;
pub mod outbox;
pub mod readiness;
pub mod upload;

mod actions;
mod cache;
mod claim;
mod config;
mod gh_args;
mod gh_parse;
mod gh_run;
mod gh_types;
mod page;
mod page_html;
mod page_types;
mod queries;
mod types;
mod upload_files;
mod upload_put;
mod upload_types;
mod watch;

pub use actions::flush_outbox;
pub use claim::{finish_with, receipt_with, release_with, start_with, start_with_aware, task_is_private};
pub use config::{PRIVATE_FILE, SEED_FILE};
pub use queries::{gather_facts, gather_facts_with, task_by_id, task_labels, task_repo_dirs, view_with};
pub use types::TaskError;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("tasks").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;

#[cfg(test)]
#[path = "claim_test.rs"]
mod private_marker_tests;
