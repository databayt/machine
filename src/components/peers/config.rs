use std::{
    ffi::OsString,
    path::{Path, PathBuf},
};

/// The environment name of a run's token: the door bus's own, so one token names one run everywhere.
pub(super) use crate::door::bus::BUS_ENV;

/// The MCP server's name, as the agent sees it.
pub(super) const SERVER_NAME: &str = "peers";
/// The Tauri event a `session_send` is announced on; the chat's queue picks it up.
pub(super) const EVENT_SEND: &str = "peers://send";
/// The longest request line.
pub(super) const MAX_LINE: usize = 64 * 1024;
/// The longest text `session_send` takes, in characters.
pub(super) const SEND_MAX: usize = 4000;
/// The longest `session_list` query.
pub(super) const QUERY_MAX: usize = 200;
/// `session_read`: the default, least and most tokens.
pub(super) const READ_DEFAULT: usize = 8000;
pub(super) const READ_MIN: usize = 200;
pub(super) const READ_MAX: usize = 16_000;
/// `session_wait`: the default and the longest wait, in seconds.
pub(super) const WAIT_DEFAULT: u64 = 120;
pub(super) const WAIT_MAX: u64 = 600;
/// How often a waiting call looks again.
pub(super) const WAIT_POLL_MS: u64 = 2000;
/// A transcript written within this many seconds is a running session.
pub(super) const LIVE_SECS: u64 = 120;
/// How far back a Claude Code session is listed, and how many of each kind.
pub(super) const WINDOW_SECS: u64 = 7 * 24 * 3600;
pub(super) const CLI_MAX: usize = 50;
pub(super) const MACHINE_MAX: usize = 50;
/// The most of a transcript's end that is read.
pub(super) const TAIL_BYTES: u64 = 32 * 1024 * 1024;
/// The awareness note: its length in characters, the sessions it names, the paths per session.
pub(super) const NOTE_MAX: usize = 600;
pub(super) const NOTE_SESSIONS: usize = 4;
pub(super) const NOTE_PATHS: usize = 3;
pub(super) const NOTE_TAIL_BYTES: u64 = 256 * 1024;

/// The folder of the socket: `KUN_PEERS_DIR` when set and not empty, else `<machine dir>/peers`.
pub(super) fn resolve_dir(env: Option<OsString>, machine: &Path) -> PathBuf {
    match env {
        Some(v) if !v.is_empty() => PathBuf::from(v),
        _ => machine.join("peers"),
    }
}

/// Where the app listens and the proxy connects (a short path: macOS caps a socket at 104 bytes).
pub(super) fn socket_path() -> Option<PathBuf> {
    #[cfg(unix)]
    {
        let machine = crate::pack::machine_dir().ok()?;
        Some(resolve_dir(std::env::var_os("KUN_PEERS_DIR"), &machine).join("p.sock"))
    }
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").unwrap_or_default();
        let user: String = user.chars().filter(char::is_ascii_alphanumeric).collect();
        Some(PathBuf::from(format!(r"\\.\pipe\kun-peers-{user}")))
    }
}
