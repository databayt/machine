//! files — a read-only window onto `~/.claude`, the repos root and the notes folder, for the Root tab's column view.
//!
//! The sandbox is the whole point: every path is rejected if it holds `..`, canonicalized (which
//! follows symlinks), and must then sit under one of the roots. A symlink that leaves the roots
//! is listed as `blocked` and can neither be opened nor read. Nothing here writes; `reveal` only
//! asks the OS file manager to show a path.

mod actions;
mod archive;
mod cloud;
mod complete;
mod config;
mod queries;
mod sandbox;
mod synced;
mod types;

pub use types::{ContentKind, EntryKind, FileData, FileEntry, FilesError, PathMatch, Root, Source, SourceKind};
pub(crate) use sandbox::plain;
pub(crate) use synced::synced_roots;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("files").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
