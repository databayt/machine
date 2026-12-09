use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::model::{FixKind, Localized, StepStatus};

/// The doctor's level: green (nothing missing), orange (only extras missing), red (a core step
/// missing) or unknown (no run has left a state yet). Only red blocks.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "readiness/types.ts")]
pub enum GateLevel {
    Green,
    Orange,
    Red,
    #[default]
    Unknown,
}

impl GateLevel {
    /// The heartbeat's word; `None` for unknown (nothing is sent).
    pub(super) fn word(self) -> Option<&'static str> {
        match self {
            Self::Green => Some("green"),
            Self::Orange => Some("orange"),
            Self::Red => Some("red"),
            Self::Unknown => None,
        }
    }
}

/// The doctor's verdict: the gate steps that apply to this machine and which of them fail, from the
/// latest readiness state.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "readiness/types.ts")]
pub struct GateView {
    pub level: GateLevel,
    /// May contribute: any level but red (unknown never blocks).
    pub pass: bool,
    /// Gate steps that do not pass (core then extra), in catalog order.
    pub failing: Vec<String>,
    /// The failing core steps.
    pub core_failing: Vec<String>,
    /// The failing extra steps.
    pub extra_failing: Vec<String>,
    /// Every gate step that applies here, in catalog order.
    pub steps: Vec<String>,
    /// When the state was written (ISO); empty when there is no state.
    pub at: String,
}

impl Default for GateView {
    fn default() -> Self {
        Self {
            level: GateLevel::Unknown,
            pass: true,
            failing: Vec::new(),
            core_failing: Vec::new(),
            extra_failing: Vec::new(),
            steps: Vec::new(),
            at: String::new(),
        }
    }
}

/// What a card (a launcher lane or a web seat) draws: how ready it is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "readiness/types.ts")]
pub enum CardKind {
    Lane,
    Seat,
}

/// A card's level: the worst thing its steps say.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "readiness/types.ts")]
pub enum CardLevel {
    Green,
    Orange,
    Red,
    Unknown,
}

/// A step a card still waits on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct CardMissing {
    pub id: String,
    pub title: Localized,
    pub stage: String,
}

/// One card's health, from the latest readiness state alone (no probe runs).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct CardHealth {
    pub id: String,
    pub kind: CardKind,
    pub level: CardLevel,
    /// The steps that do not pass, failing or not looked at yet, in catalog order.
    pub missing: Vec<CardMissing>,
}

/// What `readiness_fix` did.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct FixOutcome {
    pub kind: FixKind,
    pub ok: bool,
    pub message: Option<String>,
    /// Set when no terminal window could be opened (no `osascript`, no emulator): the line the
    /// person runs in the app's Terminal tab. `message` already says so in words.
    pub command: Option<String>,
}

/// One step and why it did not come out cleanly.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct StepNote {
    pub id: String,
    pub detail: String,
}

/// An uninstall the runner will not run: the person runs `cmd` in Terminal.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct Handoff {
    pub id: String,
    /// From the catalog, never from the event text.
    pub cmd: String,
    pub keystone: bool,
}

/// What `readiness_uninstall` did, per requested step.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct UninstallOutcome {
    pub removed: Vec<String>,
    /// Another installed step needs it.
    pub blocked: Vec<StepNote>,
    pub failed: Vec<StepNote>,
    pub handoff: Vec<Handoff>,
    pub cancelled: bool,
}

#[allow(clippy::struct_excessive_bools)]
/// One row of the Agents & tools tab: a probe merged with its catalog step.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct AgentToolRow {
    pub id: String,
    /// `agent` or `tool`.
    pub kind: String,
    pub label: String,
    pub installed: bool,
    pub path: Option<String>,
    pub version: Option<String>,
    pub needs_key: bool,
    pub step_id: Option<String>,
    pub status: Option<StepStatus>,
    pub detail: String,
    pub can_fix: bool,
    pub can_update: bool,
}

/// What the heartbeat tells kun about readiness.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadinessBeat {
    pub percent: u32,
    pub failing: Vec<String>,
    pub catalog_version: Value,
    /// The doctor verdict (kun's `readinessSchema.gate`); absent without a catalog.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gate: Option<GateBeat>,
}

/// kun's `gateSchema`: `{level, pass, failing, at}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GateBeat {
    /// `green`, `orange` or `red`.
    pub level: &'static str,
    pub pass: bool,
    pub failing: Vec<String>,
    pub at: String,
}

#[derive(Debug, thiserror::Error)]
pub enum ReadinessError {
    #[error("kun has no readiness catalog here ({0}); update the kun checkout")]
    NoCatalog(String),
    #[error("the readiness catalog is damaged: {0}")]
    BadCatalog(String),
    #[error("not a step id: {0}")]
    BadId(String),
    #[error("no such step: {0}")]
    UnknownStep(String),
    #[error("step {0} has no fix")]
    NoFix(String),
    #[error("step {0} is not a read-and-confirm step")]
    NotAck(String),
    #[error("step {0} has no uninstall to run in Terminal")]
    NoUninstall(String),
    #[error("another readiness run is going; wait or cancel it")]
    Busy,
    #[error("node is not installed, so the provision script cannot run")]
    NoNode,
    #[error("the provision script is missing: {0}")]
    NoScript(String),
    #[error("could not start {0}: {1}")]
    Spawn(&'static str, String),
    #[error("the run exited with {0} and no result")]
    Failed(String),
    #[error("{0}")]
    Invalid(&'static str),
    #[error("{0}")]
    Other(String),
}

impl Serialize for ReadinessError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
