//! engine — keeps the teammate's `~/kun` checkout current and shows how healthy it is.
//!
//! Everything runs as a subprocess of the real `git` / `bash`: machine never reimplements
//! the engine. Updates are fast-forward only (never reset, never force). The parsing is
//! pure (`strip_ansi`, `parse_behind`, `summarize_pull`) so it is unit-tested.

mod actions;
mod config;
mod parse;
mod queries;
mod run;
mod types;
mod update;

pub use parse::{clip_tail, parse_behind, parse_head, parse_porcelain_z, strip_ansi, summarize_pull};
pub use queries::{claude_dir, kun_dir, read_state, read_status};
pub use types::{EngineError, EngineStatus, HealthReport, LiveState, UpdateReport};
pub use update::{pull, restore_skill_mirror, run_health};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("engine")
        .invoke_handler(actions::handler())
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
