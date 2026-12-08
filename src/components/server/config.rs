use std::time::Duration;

/// Reading the state is quick; a script that takes longer than this is stuck.
pub const STATUS_TIMEOUT: Duration = Duration::from_secs(15);
/// The person is typing a password in the system's own dialog: give them time, never under 5 minutes.
pub const CHANGE_TIMEOUT: Duration = Duration::from_mins(10);
/// Switching the task runner needs no password.
pub const RUNNER_TIMEOUT: Duration = Duration::from_mins(1);

/// The runner's script, relative to kun's checkout.
pub(super) const RUNNER_SCRIPT: &str = ".claude/scripts/dispatch/install.mjs";
