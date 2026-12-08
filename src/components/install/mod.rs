//! install — the app installs a fresh computer, and the sign-in pages run inside it.
//!
//! The one-liner only opens this app; everything else happens here (the contract is
//! `kun/.claude/scripts/bootstrap/CONTRACT.md`, kun#254, machine#39):
//!
//! 1. **Fetch** the bootstrap scripts and the task adapters over https from `databayt/kun` into
//!    `<machine dir>/bootstrap/` (kun is not cloned yet, so nothing can be read from it).
//! 2. **Privileged**, once: the system password dialog (macOS `osascript … with administrator privileges`,
//!    Linux `pkexec`; Windows has none, the installer's UAC was it).
//! 3. **Bootstrap**, as the person, stdin `/dev/null`: `from-app-*.sh|ps1`. Every contract line it prints
//!    becomes a typed [`InstallEvent`] on `install:event`; [`InstallSnapshot`] is what a reload reads back.
//! 4. On `GH_CODE:<code>` a **task page** (the `github-device` adapter) opens as a hidden child webview
//!    (the same machinery as the Brainstorm seats, `web::open_task`). It is polled once a second; the app
//!    fills the code in, and only when a person must act (password, CAPTCHA, 2FA) is it laid over the
//!    Install screen with one plain line. [`Poll`] decides every move and is pure.
//! 5. On `DONE`, the readiness first run takes over (`readiness::after_install`).
//!
//! No shell is involved anywhere: programs get argument vectors, and the one string that crosses a
//! shell (the osascript command) is quoted by a pure function.

mod actions;
mod config;
mod fetch;
mod lanes;
mod parse;
mod plan;
mod poll;
mod process;
mod repair;
mod run;
mod snapshot;
mod state;
mod supervise;
mod tasks;
mod types;
mod validation;

pub use config::PHASES;
pub use lanes::privileged_failure;
pub use parse::parse_line;
pub use plan::{
    Fetch, Lane, Os, RunPlan, brain_command, fetch_plan, osascript_args, privileged_command, privileged_log_path, privileged_shell, run_plan, script_files,
    user_command,
};
pub use poll::{Action, Poll, TaskState, task_state_from};
pub use process::{LogTail, kill_group_command};
pub use repair::{repair_view, should_repair};
pub use snapshot::{InstallSnapshot, phase_rank};
pub use state::{InstallState, load_state_in, save_state_in};
pub use tasks::{TaskJob, task_for_driver};
pub use types::{AuthView, InstallError, InstallEvent, Item, OrgStatus, PhaseView, Pick, RepairState, Stage, TaskKind, TaskView};
pub use validation::{valid_auth_code, valid_code, valid_login, valid_step_id, valid_user};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("install").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
