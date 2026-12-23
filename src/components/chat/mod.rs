//! chat — sends a prompt to the teammate's agent CLI and streams what comes back.
//!
//! `ask` builds a [`driver::Job`] that runs inside the profile's workspace (or the department's
//! pack folder when there is no profile), streams
//! every normalized event down a Tauri `Channel`, and remembers the session so the
//! conversation can be reopened. `stop` cancels a running job; dropping the run kills the
//! child process (`kill_on_drop`), so a stopped job leaves nothing behind.

/// Which chat models are ready (see the module).
pub mod ready;
pub mod repo_menu;
/// The grey next message after a reply.
pub mod suggest;

mod actions;
mod ask;
mod blocked;
mod caller;
pub(crate) mod carry;
pub(crate) mod carry_pure;
mod class;
mod clean;
mod code;
mod do_marker;
mod extras;
mod cutoff;
mod fallback;
mod focus;
mod machine_aware;
mod notice;
mod pick;
mod preview;
mod opening;
mod prompt;
mod refine;
mod rehearse;
mod repo;
mod run;
mod running;
mod seat_brief;
mod session;
mod servers;
mod setup;
mod signin;
mod tool;
mod transcript;
mod turn;
mod types;

pub use refine::GATHER_REPO_FLAG;
pub use rehearse::rehearsing;
pub use running::cancel;
pub use types::{BlockEntry, ChatError, RefineFocus, RunPick, RunState};

pub(crate) use class::{private_allowed, run_class_in};
pub(crate) use caller::chat_record;
pub(crate) use code::code_clone;
pub(crate) use repo::validate_repo;
pub(crate) use running::{register, valid_job_id};
pub(crate) use session::department_for;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("chat")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            let handle = app.clone();
            ready::set_notifier(move || {
                let _ = tauri::Emitter::emit(&handle, ready::EVENT, ());
            });
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
