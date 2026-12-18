//! gabriel — the boundary to Jibril, kun's planner.
//!
//! Machine never plans itself: it calls kun's `gabriel.mjs plan` (the planner calls a model there, not
//! here), shows the preview, and opens issues only when the person presses Accept. Everything goes through
//! three commands: `gabriel_plan` (a dry run, saved under `~/.kun/machine/plans/<id>.json`), `gabriel_open`
//! (replays exactly the previewed steps with `--steps-file`, no second model call) and `gabriel_status`.
//! The script runs as argv, never through a shell, with a timeout and `kill_on_drop`; parsing is pure.

pub mod aware;
pub mod company;

mod actions;
mod config;
mod parse;
mod plans;
mod run;
mod types;
mod validation;

pub use types::{ChildRow, GabrielError, OpenedStep, PlanOpened, PlanPreview, PlanStatus, PlanStep};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("gabriel").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
