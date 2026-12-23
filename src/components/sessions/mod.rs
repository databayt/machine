//! sessions — the list of conversations, kept in `~/.kun/machine/sessions.json`.
//!
//! The agent CLIs own the transcripts; machine only remembers which sessions it started
//! (id, title, department, driver) so a teammate can reopen one. Writes are atomic.

mod actions;
mod cli;
mod queries;
mod storage;
mod types;
mod validation;

pub use actions::{delete_in, mark_cited, mark_cited_in, mark_plain, mark_plain_in, mark_private, mark_private_in, rename_in, set_context_in, touch, upsert_in};
pub(crate) use cli::head_title;
pub use cli::{cli_has, cli_has_in, cli_sessions, cli_sessions_in, project_slug};
pub use queries::{driver_of, get_in, is_plain, is_plain_in, is_private, is_private_in, list_in};
pub use types::{CliSession, Session, SessionsError};
pub use validation::clean_keyword;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("sessions").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
