use std::{collections::BTreeSet, path::Path};

use serde::{Deserialize, Serialize};

use super::{
    config::STATE_FILE,
    snapshot::InstallSnapshot,
    types::{InstallEvent, Pick, Stage},
};

/// What survives a restart: the pick, which lanes finished, where the run was, its last line.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct InstallState {
    pub pick: Option<Pick>,
    /// Lanes that finished: `privileged` is never asked twice.
    pub done: BTreeSet<String>,
    pub stage: Stage,
    pub last_line: String,
}

impl InstallState {
    /// Notes what an event changes; true when the file is worth writing.
    pub fn observe(&mut self, event: &InstallEvent) -> bool {
        match event {
            InstallEvent::Stage { stage } => {
                self.stage = *stage;
                true
            }
            InstallEvent::Progress { label, .. } => {
                self.last_line.clone_from(label);
                true
            }
            InstallEvent::Done => {
                // A finished install starts clean next time: the password step is asked again.
                self.stage = Stage::Done;
                self.done.clear();
                true
            }
            InstallEvent::Failed { message } => {
                self.stage = Stage::Failed;
                self.last_line.clone_from(message);
                true
            }
            _ => false,
        }
    }

    /// Whether a restart should carry on by itself: the run was cut short mid-way.
    #[must_use]
    pub const fn resumable(&self) -> bool {
        self.pick.is_some() && matches!(self.stage, Stage::Fetching | Stage::Privileged | Stage::Bootstrap)
    }

    /// Puts what was saved on a fresh snapshot (before any run in this app session).
    pub fn hydrate(&self, snap: &mut InstallSnapshot) {
        snap.pick = self.pick;
        snap.resume = self.resumable();
        if self.stage == Stage::Failed && self.pick.is_some() {
            snap.stage = Stage::Failed;
            snap.failure = Some(self.last_line.clone());
        }
    }
}
/// The saved state in `dir`; defaults when absent or unreadable.
#[must_use]
pub fn load_state_in(dir: &Path) -> InstallState {
    std::fs::read_to_string(dir.join(STATE_FILE)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

/// Writes the state atomically.
///
/// # Errors
/// When the folder or file cannot be written.
pub fn save_state_in(dir: &Path, state: &InstallState) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join(format!("{STATE_FILE}.tmp"));
    std::fs::write(&tmp, serde_json::to_string_pretty(state).map_err(std::io::Error::other)?)?;
    std::fs::rename(tmp, dir.join(STATE_FILE))
}
