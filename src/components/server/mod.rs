//! server — "Server mode" in Settings: this computer works as a quiet server. The screen goes dark after a chosen
//! time, the machine stays awake and keeps working. kun ships one script per OS that does the work behind the
//! system's own password prompt and can put everything back; this feature only runs it.
//!
//! Safety, in one place: no shell anywhere (argv only); the only text the page can influence is a whole number
//! that is one of 5, 10, 15, 30 and one fixed flag; kun's folder is refused when its path holds a character the
//! macOS script cannot carry safely (it re-runs itself as root with its own path inside a string).
//! An unknown or failed answer always falls to the safe side: not applied, runner off.

mod actions;
mod calls;
mod config;
mod parse;
mod queries;
mod run;
mod types;
mod validation;

pub use actions::{apply_with, choose_with, rollback_with, runner_set_with};
pub use calls::{apply_verb, last_line, script_for};
pub use config::{CHANGE_TIMEOUT, RUNNER_TIMEOUT, STATUS_TIMEOUT};
pub use parse::{parse_runner, parse_status};
pub use queries::{runner_status_with, status_with};
pub use run::SystemRunner;
pub use types::{Call, DisplayMinutes, Program, RunOut, Runner, RunnerStatus, ServerError, ServerStatus, Wants};
pub use validation::{kun_path_is_safe, runner_source_has_verbs};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("server").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
