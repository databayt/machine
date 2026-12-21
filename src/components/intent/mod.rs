//! intent — reads what a person is typing and offers the next missing detail with real options, offline and
//! without a model. Two commands: `read` (the page's gate and task, plus what to ask next) and `options`.
//!
//! The message reader is a port of the page's (`read.rs`, equal to it case by case in `parity.fixture.json`); the slots
//! of the matched formula (or the category's requirements) say what is still missing (`slots.rs`); the options come
//! from this computer's repositories, a repository's pages, the formula's choices and the sales pipeline (`options.rs`).
//!
//! The packs, vocabulary, categories and catalog are folded once into an [`Index`] and kept for a couple of minutes;
//! it is rebuilt when it is old and when the vocabulary file changes. Nothing here logs a text, an option or a name.

pub mod details;
pub mod fold;
pub mod options;
pub mod question;
pub mod questions;
pub mod read;
pub mod slots;

mod actions;
mod cache;
mod categories;
mod config;
mod engine;
mod folded;
mod formulas;
mod gating;
mod index;
mod inputs;
mod kinds;
mod learn;
mod points;
mod route;
mod scoring;
mod shapes;
mod sources;
mod subs;
mod task;
mod types;

pub use index::{Analysis, Index};
pub use types::{IntentError, OptionsRequest, Reading, Request};

/// The page's reader for callers inside the app (the gate's `prepare`): the same read the `read` command makes, without the
/// round trip. Blocking: call off the async workers.
///
/// # Errors
/// When an input is over its limit.
pub fn read_now(request: &Request) -> Result<Reading, IntentError> {
    cache::current().read(request)
}

use cache::current;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("intent")
        .invoke_handler(actions::handler())
        .setup(|_app, _api| {
            // Folded before the first message is typed, so the first pause does not wait for the disk.
            tauri::async_runtime::spawn_blocking(|| {
                let _ = current();
                let _ = options::repo_names();
            });
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;

#[cfg(test)]
#[path = "door_test.rs"]
mod door_tests;

#[cfg(test)]
#[path = "exam_test.rs"]
mod exam_tests;
