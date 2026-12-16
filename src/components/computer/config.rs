use std::{
    ffi::OsString,
    path::{Path, PathBuf},
    time::Duration,
};

/// The environment name of a run's token: the door bus's own, so one token names one run everywhere.
pub(super) use crate::door::bus::BUS_ENV;

/// The MCP server's name, as the agent sees it. Never `computer-use` (Claude Desktop's sessions already have it).
pub(super) const SERVER_NAME: &str = "kun-computer";
/// Written on every event Kun makes (`CGEvent` user data, Windows `dwExtraInfo`), so the listener that gives way to the
/// person never takes Kun's own typing for theirs. Any app could copy it: it tells events apart, it proves nothing.
#[cfg(any(target_os = "macos", windows))]
pub(crate) const OWN_EVENT: i32 = 0x4B55_4E31;
/// The Tauri event every mutating call is announced on.
pub(super) const EVENT: &str = "computer://activity";
/// Activity entries the app keeps.
pub(super) const ACTIVITY_MAX: usize = 200;
/// The longest line a request may be (a `type` of a long text, an `app_batch`).
pub(super) const MAX_LINE: usize = 4 * 1024 * 1024;
/// The longest a single `wait` may be.
pub(super) const WAIT_MAX: Duration = Duration::from_secs(30);
/// The longest a `hold_key` may be.
pub(super) const HOLD_MAX: Duration = Duration::from_secs(10);
/// Actions in one batch.
pub(super) const BATCH_MAX: usize = 50;
/// The longest side a screenshot is sent at, in pixels.
pub(super) const LONG_EDGE: u32 = 1568;
/// The most pixels a screenshot is sent at.
pub(super) const MAX_PIXELS: f64 = 1_150_000.0;
/// A PNG larger than this goes out as JPEG.
pub(super) const PNG_MAX_BYTES: usize = 1_500_000;
/// JPEG quality of that fallback.
pub(super) const JPEG_QUALITY: u8 = 80;

/// The folder of the socket: `KUN_COMPUTER_DIR` when set and not empty, else `<machine dir>/computer`.
pub(super) fn resolve_dir(env: Option<OsString>, machine: &Path) -> PathBuf {
    match env {
        Some(v) if !v.is_empty() => PathBuf::from(v),
        _ => machine.join("computer"),
    }
}

/// Where the app listens and the proxy connects, one answer for both. A unix socket is a short name in a
/// short folder (macOS caps a socket path at 104 bytes); a Windows named pipe is per user.
pub(super) fn socket_path() -> Option<PathBuf> {
    #[cfg(unix)]
    {
        let machine = crate::pack::machine_dir().ok()?;
        Some(resolve_dir(std::env::var_os("KUN_COMPUTER_DIR"), &machine).join("s.sock"))
    }
    #[cfg(windows)]
    {
        let user = std::env::var("USERNAME").unwrap_or_default();
        let user: String = user.chars().filter(char::is_ascii_alphanumeric).collect();
        Some(PathBuf::from(format!(r"\\.\pipe\kun-computer-{user}")))
    }
}
