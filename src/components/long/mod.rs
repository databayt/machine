//! long — "Go long" on an issue: kun's long mode runs a goal step by step, unattended, and leaves every step on a
//! GitHub issue. This side only asks kun's `dispatch/long.mjs` to start, list, stop and resume, and reads its steps.
//!
//! Safety, in one place:
//! - No shell: argv only, `node` found on the GUI-safe search dirs, the goal is ONE argv element.
//! - An older kun's `long.mjs` has no `--json` and no `--parent`; given `status --json` it would take those words
//!   for a goal and file a real issue. So its source is read first and nothing runs unless it carries markers only
//!   the new one has.
//! - For a task the page names its id or a run number and nothing else. The goal is the task's own title, read here; the
//!   parent, the repo and the private flag are decided here, and which agent runs it is kun's.
//! - A goal typed in the chat (`long_start_goal`) comes from the page with its repo and department, after the person's yes. The
//!   repo must be one this computer may use, and the private flag is still decided here. The plan the person picked may name
//!   free or Claude; private work names neither, and kun runs it on Claude only.
//! - Unknown or failed falls to the safe side: an unknown data class is private, an unknown kun is older, a status
//!   that cannot be read offers nothing.

mod actions;
mod config;
mod queries;
mod types;
mod validation;

pub use actions::{log_with, resume_with, start_goal_with, start_with, stop_with};
pub use config::{GOAL_MAX, SCRIPT, START_TIMEOUT, STATUS_TIMEOUT, TYPED_MAX, VERB_TIMEOUT};
pub use queries::{parse_started, parse_status, run_for, status_with};
pub use types::{LongError, LongList, LongRun, LongStarted, LongStep, Pay, TypedGoal};
pub use validation::{goal_args, goal_from_title, goal_from_words, is_private_run, source_is_new, start_args, task_is_private_run, title_of};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("long").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
