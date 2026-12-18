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
