//! setup — Machine as the control room over this computer's configuration.
//!
//! kun owns every check and every fix (`<kun>/.claude/machine/readiness.json` and
//! `<kun>/.claude/skills/provision/scripts/provision.mjs`). This feature loads the catalog, runs the
//! script, streams its NDJSON to the page, and does the three small fixes that are not the runner's
//! (hand a line to the app's Terminal tab, open a link, message an owner). Nothing here probes the computer itself.
//!
//! Commands: `readiness_state`, `readiness_run`, `readiness_cancel`, `readiness_fix`,
//! `readiness_ack`, `readiness_bootstrap`, `readiness_bootstrap_line`, `readiness_uninstall`, `heal_with_agent`, `readiness_agents_tools`,
//! `readiness_doctor`, `readiness_doctor_fix`, `readiness_cards`, `concierge_task_input`, `concierge_github_start`,
//! `concierge_github_accept`. The doctor also runs by itself in the background (`auto_doctor`).
//!
//! The doctor is the gate: the steps flagged `gate` (`core` or `extra`) that apply to this person's
//! departments. Its level (green, orange, red or unknown) is computed from the latest state
//! (`catalog::gate_view`); only red blocks. `readiness_doctor` re-checks only those steps,
//! `readiness_doctor_fix` runs the auto fixes for the failing ones.

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

mod ack;
mod actions;
mod agents;
mod cards;
mod catalog;
mod cli_signin;
pub mod concierge;
mod config;
mod doctor;
mod fix;
mod github;
mod heal;
mod lock;
pub mod model;
mod model_run;
mod model_view;
mod node;
mod repair;
mod run;
mod runs;
mod snapshot;
mod state;
mod tasks;
mod uninstall;
mod verdict;

pub use doctor::after_install;
pub use model::{GateLevel, GateView, ReadinessBeat};
pub use repair::{RepairOutcome, repair_step, repairs_reset, step_failing};
pub use runs::run_agent;
pub use snapshot::{Snapshot, snapshot};
pub use state::{beat, failing_auto_steps, gate, heal_step, iso_now, recheck_seat, shell_quote, terminal_fix_line};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("setup")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            tauri::async_runtime::spawn(doctor::auto_doctor(app.clone()));
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
