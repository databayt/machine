//! notes — Markdown notes in `~/.kun/machine/notes`, synced with kun.
//!
//! The folder is the truth on this computer: a note is a `.md` file, and any editor may change it.
//! Every minute (and a moment after a write or a delete here) the machine pulls what changed on
//! kun and pushes what changed here (`sync.rs`). Two edits to one note never overwrite each other:
//! the local text is kept in a conflict copy beside it. The page hears `notes:changed` (a
//! `SyncReport`) whenever the pull changed the folder.


use std::path::PathBuf;

use tauri::{
    Emitter, Runtime,
    plugin::{Builder, TauriPlugin},
};

mod actions;
mod frontmatter;
pub mod model;
mod names;
mod notefile;
mod push;
mod runner;
pub mod store;
pub mod sync;

use model::NotesError;

/// The notes folder (created on first use).
///
/// # Errors
/// When the folder cannot be created.
pub fn notes_dir() -> Result<PathBuf, NotesError> {
    store::notes_dir()
}

/// Asks the sync to run soon (after the debounce) instead of at the next minute. Other features that write into
/// the notes folder call it.
pub fn nudge_sync() {
    runner::KICK.notify_one();
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("notes")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            let handle = app.clone();
            let _ = runner::EMIT.set(Box::new(move |event, payload| {
                if let Err(e) = handle.emit(event, payload) {
                    tracing::debug!("could not emit {event}: {e}");
                }
            }));
            tauri::async_runtime::spawn(runner::background());
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
