//! What keeps databayt's rules out of a Claude run in an own space.
//!
//! kun's installer puts them in the person's `~/.claude`, and Claude Code finds them there twice: as the user's settings,
//! and as a project's, because every folder of this app is under the home folder and Claude looks for `.claude` in each
//! folder above the one it starts in.

use std::path::Path;

use serde_json::json;

use super::{folder::put, store::root};

const FILE: &str = "claude-settings.json";

/// The settings that leave out every instruction file of the home folder itself. The patterns are globs, with `/` on Windows too.
pub(super) fn settings(home: &Path) -> String {
    let home = home.display().to_string().replace('\\', "/");
    json!({ "claudeMdExcludes": [format!("{home}/.claude/**"), format!("{home}/CLAUDE.md"), format!("{home}/CLAUDE.local.md")] }).to_string()
}

/// The flags for a Claude run; none outside an own space. Blocking.
///
/// # Errors
/// When the settings file cannot be written: the run must not start without it.
pub fn claude_flags() -> std::io::Result<Vec<String>> {
    let Some(dir) = root() else { return Ok(Vec::new()) };
    let home = dirs::home_dir().ok_or_else(|| std::io::Error::other("this computer has no home folder"))?;
    let file = dir.join(FILE);
    put(&file, &settings(&home))?;
    Ok(["--setting-sources", "project,local", "--settings", &file.display().to_string()].map(str::to_owned).to_vec())
}
