//! media — the quick-reference media library of the selected repository, for the chat composer.
//!
//! `media_library(repo)` reads the repo checkout's first `media-manifest.json` under `src/`
//! (hogwarts keeps one at `src/components/docs/`), maps its images and videos to [`MediaItem`]s, and
//! adds the approved videos of that brand from `cdn.databayt.org/video/index.json` when it answers.
//! Results are cached in memory per repo for ten minutes. The CDN is best effort: offline or a 404
//! just means fewer items.

mod actions;
mod manifest;
mod queries;
mod types;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

pub use types::{MediaError, MediaItem};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("media").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
