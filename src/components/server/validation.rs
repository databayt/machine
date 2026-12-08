use super::types::ServerError;
use crate::settings::SERVER_MINUTES;

/// A path is safe to hand to a script when it has no quote, dollar, backtick or control character, and no
/// backslash unless it is a Windows path (where it is the separator). The macOS script runs itself again as
/// root with its own path inside a string, so anything that could end that string is refused up front.
#[must_use]
pub fn kun_path_is_safe(os: &str, kun: &str) -> bool {
    let bad = |c: char| matches!(c, '\'' | '"' | '$' | '`') || c.is_control() || (c == '\\' && os != "windows");
    !kun.is_empty() && !kun.chars().any(bad)
}

/// An older kun's `install.mjs` knows no `status` or `uninstall` and, given any other word, just writes
/// the launch file. So the source is read first and nothing is run unless it names both verbs.
#[must_use]
pub fn runner_source_has_verbs(source: &str) -> bool {
    source.contains("uninstall") && source.contains("status")
}

pub(super) fn check_minutes(minutes: u32) -> Result<(), ServerError> {
    if SERVER_MINUTES.contains(&minutes) { Ok(()) } else { Err(ServerError::BadMinutes) }
}
