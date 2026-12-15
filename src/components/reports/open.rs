//! Opens a file with the system's default app: a report's screenshot or voice note, saved to a temporary file first.

use std::{path::Path, process::Stdio};

#[cfg(target_os = "macos")]
const OPENER: &str = "/usr/bin/open";
#[cfg(windows)]
const OPENER: &str = "explorer";
#[cfg(all(unix, not(target_os = "macos")))]
const OPENER: &str = "xdg-open";

/// # Errors
/// Why the app could not be started.
pub fn open_file(path: &Path) -> Result<(), String> {
    crate::quiet::hidden(std::process::Command::new(OPENER))
        .arg(path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("could not open the file: {e}"))
}
