//! What a Claude session in a terminal tab is told when it starts: the sprint and the lead, then the pinned facts of this
//! computer's memory. The same lines a new chat gets (`gabriel::aware`, `memory::inject`), so a tab knows what the chat knows.
//!
//! The text goes to a private file and the tab gets only its path, in [`VAR`]. kun's `SessionStart` hook
//! (`session-aware.sh`) prints the file. Memory may be private, so only a Claude tab or the person's own shell gets the
//! variable, and the hook stays silent when Claude Code is pointed at another model.

use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use crate::{
    calendar::civil::parse_day,
    gabriel::aware::{self, Aware, AwareSprint},
};

/// The variable the hook reads.
pub(super) const VAR: &str = "KUN_SESSION_BRIEF";
/// The launcher that is Claude on the person's own plan (`launchers.json`).
const CLAUDE_LANE: &str = "c";

/// Whether this lane may be told: Claude, or a plain shell where the person starts it themselves. Pure.
pub(super) fn told(lane: &str) -> bool {
    lane == CLAUDE_LANE || lane == "local"
}

/// The sprint that runs on day `today` (days since 1970) in kun's `departments/sprint.json`; none between sprints. Pure.
pub(super) fn sprint_on(json: &str, today: i64) -> Option<AwareSprint> {
    let v: serde_json::Value = serde_json::from_str(json).ok()?;
    v["sprints"].as_array()?.iter().find_map(|s| {
        let day = |k: &str| s[k].as_str().and_then(parse_day);
        let (start, end) = (day("start")?, day("end")?);
        if !(start..=end).contains(&today) {
            return None;
        }
        Some(AwareSprint {
            number: u32::try_from(s["number"].as_u64()?).ok()?,
            goal: s["goal"]["en"].as_str().or_else(|| s["goal"]["ar"].as_str()).unwrap_or_default().to_owned(),
            days_left: u32::try_from(end - today).ok()?,
        })
    })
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
    let today = i64::try_from(SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs() / 86_400).ok()?;
    let block = if settings.aware {
        let sprint = fs::read_to_string(crate::pack::kun_dir().ok()?.join("departments/sprint.json")).ok().and_then(|j| sprint_on(&j, today));
        let a = Aware { dept: dept.clone(), sprint, ..Aware::default() };
        aware::render(&aware::with_lead(a, aware::lead_from_kun(&dept, &settings.login)))
    } else {
        None
    };
    let memory = crate::memory::inject::block("", Some(dept.as_str()).filter(|d| !d.is_empty()));
    write(&crate::pack::machine_dir().ok()?.join("brief"), &text(block, memory)?).ok()
}
