use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::driver::DriverKind;

/// "Which AI do you use?": the person's answer, which is also the brain script's argument.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "install/types.ts")]
pub enum Pick {
    /// `ChatGPT`, through the Codex CLI.
    Codex,
    /// Claude, through Claude Code.
    Claude,
    /// Gemini, through Antigravity.
    Agy,
    /// No account: Kun uses opencode's free model.
    None,
}
impl Pick {
    /// The word the brain script takes.
    #[must_use]
    pub const fn arg(self) -> &'static str {
        match self {
            Self::Codex => "codex",
            Self::Claude => "claude",
            Self::Agy => "agy",
            Self::None => "none",
        }
    }

    /// The driver saved in Settings: `none` keeps opencode, the free one.
    #[must_use]
    pub const fn driver(self) -> DriverKind {
        match self {
            Self::Codex => DriverKind::Codex,
            Self::Claude => DriverKind::Claude,
            Self::Agy => DriverKind::Agy,
            Self::None => DriverKind::Opencode,
        }
    }
}
/// Where the run is.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "install/types.ts")]
pub enum Stage {
    #[default]
    Idle,
    Fetching,
    Privileged,
    Bootstrap,
    Done,
    Failed,
}
/// The databayt membership after the auto-accept.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "install/types.ts")]
pub enum OrgStatus {
    Active,
    Pending,
    #[serde(rename = "none")]
    Absent,
}
/// What a task page says (`window.__kunTask.state().state`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export, export_to = "install/types.ts")]
pub enum TaskKind {
    #[default]
    Loading,
    NeedsInput,
    YourTurn,
    Done,
    Error,
}
/// Where a failed step's supervised repair stands.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[ts(export, export_to = "install/types.ts")]
pub enum RepairState {
    /// Kun's AI is working on it.
    Fixing,
    /// The step holds now.
    Fixed,
    /// The brain could not fix it; `message` is its last line.
    Gave { message: String },
}
/// One thing that happened, in the order it happened.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[ts(export, export_to = "install/types.ts")]
pub enum InstallEvent {
    /// The app's own stage changed (fetching, the password step, the bootstrap).
    Stage { stage: Stage },
    /// `PROGRESS:<phase>:<label>`: a phase started; `phase` is one of [`PHASES`].
    Progress { phase: String, label: String },
    /// `STEP_OK:<id>`.
    StepOk { id: String },
    /// `STEP_FAIL:<id>:<message>`.
    StepFail { id: String, message: String },
    /// `BRAIN_READY:<driver>`: a driver can run headless now.
    BrainReady { driver: String },
    /// `AUTH:<task>:<url>:<code>`: a sign-in needs the person.
    Auth { task: String, url: String, code: Option<String> },
    /// `GH_CODE:<code>`: gh's device code is ready.
    GhCode { code: String },
    /// `GH_DONE:<login>`: gh is signed in.
    GhDone { login: String },
    /// `ORG:<status>`.
    Org { status: OrgStatus },
    /// `TOUCH:<label>`: a prompt the person saw.
    Touch { label: String },
    /// A task page's state; `yourTurn` and `error` carry the one line to show.
    Task { id: String, state: TaskKind, detail: String },
    /// A step's repair began (`fixing`), ended (`fixed`, `gave`), or was not tried (`null`).
    Repair { id: String, state: Option<RepairState> },
    /// `DONE`.
    Done,
    /// `FAILED:<message>`, or the app's own failure.
    Failed { message: String },
}
/// One checklist row.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct Item {
    pub id: String,
    pub ok: bool,
    pub message: Option<String>,
    /// The phase the step belongs to (one of [`PHASES`]); the checklist orders by it.
    pub phase: String,
    pub repair: Option<RepairState>,
}
/// The latest label of a phase that has started.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct PhaseView {
    pub phase: String,
    pub label: String,
}
/// The task page that needs the person.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct TaskView {
    pub id: String,
    pub state: TaskKind,
    pub detail: String,
}
/// A sign-in the person must finish: the link and the code, always shown.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct AuthView {
    pub task: String,
    pub url: String,
    pub code: Option<String>,
}
#[derive(Debug, thiserror::Error)]
pub enum InstallError {
    #[error("the install is already running")]
    Busy,
    #[error("choose which AI you use first")]
    NeedPick,
    #[error("{0}")]
    Web(String),
}
impl Serialize for InstallError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
