//! ending — how a finished chat, talk or long run closes: what was done, the proof, what is still open and the next step.
//!
//! The proof comes from the run itself, never from what the agent says. `fold.rs` keeps what the run's own events show (the
//! commands it ran, the files it changed), and `verify.rs` looks each commit and file up on this computer. The agent may only
//! add what is still open and the next step, in a `kun-ending` block. A run that left nothing behind has no ending, so small
//! talk gets none. An open item becomes an issue only when the person presses the button, and never from a private chat.

mod actions;
mod block;
mod checks;
mod config;
mod file;
mod fold;
mod registry;
mod spoken;
mod types;
mod undo;
mod verify;

pub use file::{file as file_issue, owners_of, script};
pub use registry::note;
pub use types::{Ending, EndingError, Filed, Owner};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("ending").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;

#[cfg(test)]
#[path = "real_test.rs"]
mod real_tests;
