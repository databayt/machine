//! The donor side: when this machine may claim a job (pure rules), the supervised run of a template
//! (plain child processes, killed with the app), and the protocol with kun (claim, progress, done,
//! upload, finish). Nothing here runs a shell.

// Progress fractions and byte counts: the precision lost is far below what a progress bar shows.
#![allow(clippy::cast_precision_loss)]

#[path = "donor_protocol.rs"]
mod protocol;
#[path = "donor_rules.rs"]
mod rules;
#[path = "donor_run.rs"]
mod run;
#[path = "donor_template.rs"]
mod template;

pub use protocol::{
    ACTIVE_BELOW_SECS, Cleanup, Finish, Refused, claim, download, local_names, output_type, pool_root, release, report, run_claimed, valid_id,
};
pub use rules::{Snapshot, Tools, Why, gate, job_fits, kinds_available};
pub use run::{Abort, Ctl, RunError, capture, exec, lowered};
pub use template::{ToolPaths, find_models, model_dirs, pick_model, run_template};
