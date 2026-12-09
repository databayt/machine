use serde::{Deserialize, Serialize};
use serde_json::Value;
use ts_rs::TS;

use super::model::{GateView, Stage, Step};

/// Where a step stands. `pending` is ours: no run has reported on it yet.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export, export_to = "readiness/types.ts")]
pub enum StepStatus {
    #[default]
    Pending,
    Pass,
    Fail,
    Skip,
    Blocked,
    Fixing,
    Fixed,
    Human,
    UpdateAvailable,
    Updated,
    /// An uninstall is running.
    Removing,
    /// An uninstall finished.
    Removed,
    /// A status a newer runner invented.
    #[serde(other)]
    Unknown,
}

/// One line of the state file, `~/.claude/state/readiness.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct StateStep {
    pub id: String,
    #[serde(default)]
    pub status: StepStatus,
    #[serde(default)]
    pub detail: String,
    #[serde(default)]
    #[ts(type = "string | number | null")]
    pub at: Value,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "readiness/types.ts")]
pub struct ReadinessState {
    #[serde(default)]
    #[ts(type = "string | number | null")]
    pub catalog_version: Value,
    #[serde(default)]
    #[ts(type = "string | number | null")]
    pub at: Value,
    #[serde(default)]
    pub percent: f64,
    #[serde(default)]
    pub failing: Vec<String>,
    #[serde(default)]
    pub human: Vec<String>,
    #[serde(default)]
    pub steps: Vec<StateStep>,
    /// Steps the person removed on purpose; the runner reports them `skip`.
    #[serde(default)]
    pub removed: Vec<String>,
}

/// What the runner does: look, look and fix, update, or uninstall.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "readiness/types.ts")]
pub enum Mode {
    Check,
    Complete,
    Maintain,
    /// Only through `readiness_uninstall`.
    Uninstall,
}

impl Mode {
    pub(super) fn flag(self) -> &'static str {
        match self {
            Self::Check => "--check",
            Self::Complete => "--complete",
            Self::Maintain => "--maintain",
            Self::Uninstall => "--uninstall",
        }
    }
}

/// One line of the runner's NDJSON, plus two the app adds (`log`, `error`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "lowercase")]
#[ts(export, export_to = "readiness/types.ts")]
pub enum RunEvent {
    #[serde(rename_all = "camelCase")]
    Start {
        #[serde(default)]
        mode: String,
        #[serde(default)]
        #[ts(type = "string | number | null")]
        catalog_version: Value,
        #[serde(default)]
        total: u32,
    },
    Progress {
        #[serde(default)]
        #[ts(type = "string | number | null")]
        phase: Value,
        #[serde(default)]
        #[ts(type = "string | number | null")]
        of: Value,
        #[serde(default)]
        label: String,
    },
    Step {
        id: String,
        #[serde(default)]
        stage: String,
        status: StepStatus,
        #[serde(default)]
        detail: String,
    },
    Pass {
        #[serde(default)]
        n: u32,
    },
    Done {
        #[serde(default)]
        percent: f64,
        #[serde(default)]
        passed: u32,
        #[serde(default)]
        applicable: u32,
        #[serde(default)]
        failing: Vec<String>,
        #[serde(default)]
        human: Vec<String>,
    },
    /// A line the runner printed that is not an event.
    Log { line: String },
    /// The run itself failed (no node, a crash, a timeout).
    Error { message: String },
}

/// How a run ended.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct RunSummary {
    pub percent: f64,
    pub passed: u32,
    pub applicable: u32,
    pub failing: Vec<String>,
    pub human: Vec<String>,
    pub cancelled: bool,
}

/// A catalog step with where it stands.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct StepView {
    #[serde(flatten)]
    pub step: Step,
    pub status: StepStatus,
    pub detail: String,
}

/// Everything the Readiness page draws.
#[allow(clippy::struct_excessive_bools)] // four independent flags the page reads one by one
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "readiness/types.ts")]
pub struct ReadinessView {
    /// False when kun has no catalog on this computer yet.
    pub catalog_found: bool,
    #[ts(type = "string | number | null")]
    pub catalog_version: Value,
    pub stages: Vec<Stage>,
    pub steps: Vec<StepView>,
    pub percent: f64,
    pub failing: Vec<String>,
    pub human: Vec<String>,
    #[ts(type = "string | number | null")]
    pub at: Value,
    /// Whether a run has ever finished and left a state file.
    pub has_state: bool,
    /// A state file at 100%.
    pub complete: bool,
    pub os: String,
    pub role: String,
    pub departments: Vec<String>,
    /// Steps the person removed on purpose.
    pub removed: Vec<String>,
    /// The doctor's verdict; `None` when kun has no catalog on this computer.
    pub gate: Option<GateView>,
    /// The launch doctor is running in the background now (the page may have opened mid-run).
    pub doctor_running: bool,
}
