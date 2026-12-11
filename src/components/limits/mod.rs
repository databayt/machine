//! limits — the plan's usage windows (5 hours, weekly), for the bar under a chat.
//!
//! The windows exist only in Claude Code's statusline JSON, never in a `-p` stream. The kun statusline
//! writes them to `~/.kun/limits.json` (`$KUN_HOME/limits.json` when set) from every interactive session:
//! `{"updated_at": <unix s>, "five_hour": {"used_percentage": n, "resets_at": <unix s>}, "seven_day": {...}}`.
//! This feature only reads that file. A missing, damaged or stale (over six hours) file answers nothing,
//! and the bar stays hidden.

mod queries;

pub use queries::{Limits, Window, read_in, STALE_SECS};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

/// `limits` — the usage windows the statusline last wrote, or `None` when there are none worth showing.
#[tauri::command(async)]
fn limits() -> Option<Limits> {
    queries::current()
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("limits").invoke_handler(tauri::generate_handler![limits]).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
