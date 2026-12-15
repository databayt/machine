//! The background download of a model file, shared by the speech gate (`ear_silero.rs`) and the speaker model
//! (`ear_print.rs`): never waits, and one download of each file at a time.

use std::{
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
};

use crate::voice::model;

/// A model file to have on disk.
pub struct Wanted {
    pub what: &'static str,
    pub url: &'static str,
    pub size: u64,
    pub sha256: &'static str,
    pub path: PathBuf,
    /// Set while a download runs.
    pub flight: &'static AtomicBool,
}

/// Fetches `file` in the background unless it is there (`ready`) or already coming.
pub fn missing(ready: bool, file: Wanted) {
    if ready || file.flight.swap(true, Ordering::AcqRel) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        if let Err(e) = model::fetch(file.url, file.size, file.sha256, &file.path, |_| {}).await {
            tracing::warn!("voice ear: the {} did not download: {e}", file.what);
        }
        file.flight.store(false, Ordering::Release);
    });
}
