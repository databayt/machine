//! needs — one list of what waits on the person. Read-only: it looks at what other features already
//! keep and runs nothing.
//!
//! Wired here: chats whose last turn ended on a question (read from the CLI's transcript tail), agents
//! that stopped on a usage limit (`chat::ready`'s stored state), and the org's GitHub issues that wait on
//! the signed-in login (`status:review` / `needs-human`, assigned or `for:<login>`). The social drafts
//! come from the social feature's own call, on the page.

mod actions;
mod chats;
mod gh;
mod types;

pub(crate) use gh::{epoch_of, gh, valid_login};
pub use types::{Need, NeedsView};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("needs").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
