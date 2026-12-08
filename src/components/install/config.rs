use std::time::Duration;

/// The scripts, relative to `.claude/scripts/` in the kun repository.
pub(super) const SCRIPTS_BASE: &str = "https://raw.githubusercontent.com/databayt/kun/main/.claude/scripts/";
/// The task adapters (`scripts/web/tasks/`), a different root of the same repository.
pub(super) const TASKS_BASE: &str = "https://raw.githubusercontent.com/databayt/kun/main/scripts/web/tasks/";
pub(super) const TASK_FILES: [&str; 5] = ["index.json", "github-device.js", "claude-login.js", "codex-device.js", "agy-login.js"];
/// The sign-in task pages a script may ask for with `AUTH:`.
pub(super) const AUTH_TASKS: [&str; 3] = ["claude-login", "codex-device", "agy-login"];
/// The task page the install itself opens.
pub(super) const GITHUB_TASK: &str = "github-device";
pub(super) const GITHUB_DEVICE_URL: &str = "https://github.com/login/device";

pub(super) const MAX_FILE_BYTES: usize = 512 * 1024;
pub(super) const FETCH_TIMEOUT: Duration = Duration::from_secs(30);
/// Each phase may take this long (a Command Line Tools download alone can take a quarter of an hour).
pub(super) const PRIVILEGED_LIMIT: Duration = Duration::from_mins(25);
pub(super) const BOOTSTRAP_LIMIT: Duration = Duration::from_hours(1);
/// The brain's sign-in may wait fifteen minutes for the person; the script itself gives up then.
pub(super) const BRAIN_LIMIT: Duration = Duration::from_mins(20);
/// The last lines the repair brain is shown.
pub(super) const REPAIR_TAIL: usize = 40;
pub(super) const POLL_EVERY: Duration = Duration::from_secs(1);
pub(super) const MAX_ADAPTER_BYTES: u64 = 256 * 1024;
pub(super) const TAIL_LINES: usize = 6;
/// The phases the scripts name in `PROGRESS:<phase>:<label>`, in the order the checklist shows them.
pub const PHASES: [&str; 6] = ["brain", "privileged", "foundation", "github", "agents", "kun"];
pub(super) const STATE_FILE: &str = "install-state.json";
/// Ticks a page may stay unreachable or loading before the loop gives up (one tick is a second).
pub(super) const LOAD_TICKS: u32 = 90;
/// Consecutive `needs-input` ticks the adapter gets to move the page on: it steps for the first few,
/// then waits, then gives up.
pub(super) const STEP_TICKS: u32 = 6;
pub(super) const STUCK_TICKS: u32 = 45;
/// Every task page this install can open.
pub(super) const ALL_TASKS: [&str; 4] = [GITHUB_TASK, "claude-login", "codex-device", "agy-login"];
