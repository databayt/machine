//! What a Claude session in a terminal tab is told when it starts: the sprint and the lead, then the pinned facts of this
//! computer's memory. The same lines a new chat gets (`gabriel::aware`, `memory::inject`), so a tab knows what the chat knows.
//!
//! The text goes to a private file and the tab gets only its path, in [`VAR`]. kun's `SessionStart` hook
//! (`session-aware.sh`) prints the file. Memory may be private, so only a Claude tab or the person's own shell gets the
//! variable, and the hook stays silent when Claude Code is pointed at another model.

use std::{
    fs,
    path::{Path, PathBuf},
};

/// The variable the hook reads.
pub(super) const VAR: &str = "KUN_SESSION_BRIEF";
/// The launcher that is Claude on the person's own plan (`launchers.json`).
const CLAUDE_LANE: &str = "c";

/// Whether this lane may be told: Claude, or a plain shell where the person starts it themselves. Pure.
pub(super) fn told(lane: &str) -> bool {
    lane == CLAUDE_LANE || lane == "local"
}

/// The two blocks as one text; none when both are empty. Pure.
pub(super) fn text(aware: Option<String>, memory: Option<String>) -> Option<String> {
    let parts: Vec<String> = [aware, memory].into_iter().flatten().collect();
    (!parts.is_empty()).then(|| parts.join("\n\n") + "\n")
}

/// Writes `text` to `<dir>/session.md`, readable by the person alone.
pub(super) fn write(dir: &Path, text: &str) -> std::io::Result<PathBuf> {
    fs::create_dir_all(dir)?;
    let path = dir.join("session.md");
    let tmp = dir.join(format!("session.{}.tmp", std::process::id()));
    fs::write(&tmp, text)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600))?;
    }
    fs::rename(&tmp, &path)?;
    Ok(path)
}

/// The brief for a new tab, or none: nothing to say, the awareness switch off, or any failure. A tab never waits on it
/// or fails for it. Blocking file reads.
pub(super) fn prepare(lane: &str) -> Option<PathBuf> {
    if !told(lane) {
        return None;
    }
    let settings = crate::settings::load().ok()?;
    let dept = crate::profile::effective_department(&crate::profile::current().ok()?.profile, &settings.department);
    let block = settings.aware.then(|| crate::gabriel::company::public_block(&dept, &settings.login)).flatten();
    let memory = crate::memory::inject::block("", Some(dept.as_str()).filter(|d| !d.is_empty()));
    write(&crate::pack::machine_dir().ok()?.join("brief"), &text(block, memory)?).ok()
}
