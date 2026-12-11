use std::{
    ffi::OsString,
    path::{Path, PathBuf},
    time::Duration,
};

/// The environment name of a run's token: the door bus's own, so one token names one run everywhere.
pub(super) use crate::door::bus::BUS_ENV;

/// The MCP server's name, as the agent sees it.
pub(super) const SERVER_NAME: &str = "secret";
/// The one tool.
pub(super) const TOOL: &str = "request_secret";
/// The Tauri event a request is announced on, and the one that closes a card nobody answered.
pub(super) const EVENT_ASK: &str = "secret://ask";
pub(super) const EVENT_DONE: &str = "secret://done";
/// The Keychain account every secret is filed under: `security find-generic-password -s <name> -a kun -w`.
pub(super) const ACCOUNT: &str = "kun";
/// How long a person has: after this the call returns `declined`.
pub(super) const TIMEOUT: Duration = Duration::from_secs(600);
/// The longest request line, and the longest value.
pub(super) const MAX_LINE: usize = 64 * 1024;
pub(super) const VALUE_MAX: usize = 8 * 1024;
pub(super) const NAME_MAX: usize = 64;
pub(super) const REASON_MAX: usize = 240;

/// The folder of the socket: `KUN_SECRET_DIR` when set and not empty, else `<machine dir>/secret`.
pub(super) fn resolve_dir(env: Option<OsString>, machine: &Path) -> PathBuf {
    match env {
        Some(v) if !v.is_empty() => PathBuf::from(v),
        _ => machine.join("secret"),
    }
}

/// Where the app listens and the proxy connects, one answer for both (a short path: macOS caps a socket at 104 bytes).
pub(super) fn socket_path() -> Option<PathBuf> {
    #[cfg(unix)]
    {
        let machine = crate::pack::machine_dir().ok()?;
        Some(resolve_dir(std::env::var_os("KUN_SECRET_DIR"), &machine).join("s.sock"))
    }
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").unwrap_or_default();
        let user: String = user.chars().filter(char::is_ascii_alphanumeric).collect();
        Some(PathBuf::from(format!(r"\\.\pipe\kun-secret-{user}")))
    }
}
