use std::{path::PathBuf, time::Duration};

pub(super) use crate::door::bus::BUS_ENV;

/// What a run names as its `--permission-prompt-tool`: this server's one tool, as Claude Code spells it.
pub(crate) const PROMPT_TOOL: &str = "mcp__permit__ask";

pub(super) const SERVER_NAME: &str = "permit";
pub(super) const TOOL: &str = "ask";
pub(super) const EVENT_ASK: &str = "permit://ask";
pub(super) const EVENT_DONE: &str = "permit://done";
/// How long a person has; after this the step is refused.
pub(super) const TIMEOUT: Duration = Duration::from_mins(10);
/// How long a person has for Claude's own question or a plan to read: below the driver's limit for a silent run.
pub(super) const READ_TIMEOUT: Duration = Duration::from_mins(25);
/// Claude Code's own tools that are a question to the person, in every mode.
pub(super) const QUESTION_TOOL: &str = "AskUserQuestion";
pub(super) const PLAN_TOOL: &str = "ExitPlanMode";
/// The variable of a run that plans: the mode the chat is in, which an accepted plan goes on in.
pub(crate) const AFTER_ENV: &str = "KUN_AFTER_PLAN";
/// The longest string of a question or a plan that goes to the app: it is read whole.
pub(super) const READ_MAX: usize = 60_000;
/// The longest string of a call that goes to the app: a file being written can be large, and the card shows only its head.
pub(super) const SHOWN_MAX: usize = 4000;

/// Where the app listens and the proxy connects (macOS caps a socket's path at 104 bytes).
pub(super) fn socket_path() -> Option<PathBuf> {
    #[cfg(unix)]
    {
        Some(crate::pack::machine_dir().ok()?.join("permit/s.sock"))
    }
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").unwrap_or_default();
        let user: String = user.chars().filter(char::is_ascii_alphanumeric).collect();
        Some(PathBuf::from(format!(r"\\.\pipe\kun-permit-{user}")))
    }
}
