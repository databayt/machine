//! The chat's errors and the shapes the page reads.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::{
    model::BrainError,
    driver::{DriverError, DriverKind, PermissionMode},
    pack::PackError,
    profile::ProfileError,
    settings::SettingsError,
};

impl Serialize for ChatError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

#[derive(Debug, thiserror::Error)]
pub enum ChatError {
    #[error("job id is invalid")]
    BadJobId,
    #[error("a job with this id is already running")]
    Duplicate,
    #[error("that repository is not available for this machine or is not cloned here")]
    BadRepo,
    #[error("{0} is not in your profile's repositories")]
    RepoNotAllowed(String),
    #[error("this department has no route `{0}`")]
    BadRoute(String),
    #[error("{0}")]
    Refine(String),
    #[error("task id is invalid")]
    BadTask,
    #[error("a web run needs its seat (chatgpt, deepseek, glm or gemini)")]
    BadSeat,
    #[error("the thread id must be 1 to 80 letters, digits, dashes or underscores")]
    BadThread,
    #[error("that task was not started here: start it from the task list first")]
    TaskNotStarted,
    #[error("the model is not valid: use letters, digits and . _ : / @ # - (never Fable), up to 128 characters")]
    BadPick,
    #[error("cannot carry the chat: {0}")]
    Carry(String),
    #[error("a tool is `blender` or `filmcraft`")]
    BadTool,
    #[error("the {0} tool is not set up on this computer")]
    ToolMissing(&'static str),
    #[error(transparent)]
    Settings(#[from] SettingsError),
    #[error(transparent)]
    Pack(#[from] PackError),
    #[error(transparent)]
    Profile(#[from] ProfileError),
    #[error(transparent)]
    Driver(#[from] DriverError),
    #[error(transparent)]
    Brain(#[from] BrainError),
}

/// What the UI knew before Rust did: the formula it filled, when it was tapped, and when Send was pressed (ms since the epoch).
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RunTiming {
    pub(super) formula: Option<String>,
    pub(super) t_tap: Option<u64>,
    pub(super) t_send: Option<u64>,
}

/// The person's sticky choice of model and effort for the agent being run (`ask`'s `pick`).
#[derive(Debug, Clone, Default, Deserialize, TS)]
#[ts(export, export_to = "chat/types.ts")]
pub struct RunPick {
    /// The driver the pick was made for. It applies only when that driver is the one that runs: a profile
    /// that locks another one, or a rung of the ladder, drops it. A pick without one is dropped.
    #[ts(optional)]
    pub driver: Option<DriverKind>,
    #[ts(optional)]
    pub model: Option<String>,
    #[ts(optional)]
    pub effort: Option<String>,
}

/// What the chat needs to say honestly whether a pick will apply (`run_state`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "chat/types.ts")]
pub struct RunState {
    /// The agent a run goes to when the chat does not choose: the profile's when it fixes one, else Settings'.
    pub driver: DriverKind,
    /// The profile fixes the agent: the person cannot pick another.
    pub driver_locked: bool,
    /// The free route Settings → Model chose (its label), when there is one: Claude runs go through it.
    pub free_route: Option<String>,
    /// The Claude model Settings → Model pins (`opus` or `sonnet`); `None` for auto.
    pub pinned_model: Option<String>,
    /// The mode a chat starts in, and whether this profile may run in `bypass`.
    pub permission: PermissionMode,
    pub bypass_allowed: bool,
}

/// One block of a repo, as kun's index lists it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "chat/types.ts")]
pub struct BlockEntry {
    /// The block's keyword (`admission`).
    pub name: String,
    /// Where it lives in the repo (`src/components/school-dashboard/admission`); empty when the index has none.
    pub path: String,
}

/// What the person is focused on when they ask for a rewrite: the sub-department, the block (and its folder),
/// the open issue and the sprint. Every field is optional; an empty focus changes nothing in the prompt.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "chat/types.ts")]
#[serde(default, rename_all = "camelCase")]
pub struct RefineFocus {
    pub sub: Option<String>,
    pub block: Option<String>,
    /// The block's folder in the repo (`src/components/school-dashboard/admission`).
    pub block_path: Option<String>,
    /// `databayt/<repo>#<n>`.
    pub issue_ref: Option<String>,
    pub issue_title: Option<String>,
    pub sprint_number: Option<u32>,
    pub sprint_goal: Option<String>,
}
