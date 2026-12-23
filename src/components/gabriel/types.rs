use std::io;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// One planned step as the preview shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct PlanStep {
    pub n: u32,
    pub title: String,
    #[serde(default)]
    pub acceptance: String,
    #[serde(default)]
    pub dept: String,
    #[serde(default)]
    pub sub: Option<String>,
    #[serde(default)]
    pub formula: Option<String>,
    /// The tool the step uses, from its department's own table.
    #[serde(default)]
    pub tool: Option<String>,
    /// Why it is not the tool that was asked for (a paid one that is not set up here).
    #[serde(default)]
    pub tool_note: Option<String>,
    /// Another agent than Claude does the step (`codex`, `opencode`): only one that reads.
    #[serde(default)]
    pub agent: Option<String>,
    #[serde(default)]
    pub lane: String,
    #[serde(default)]
    pub repo: String,
    /// The `n` of the steps this one waits for.
    #[serde(default)]
    pub deps: Vec<u32>,
    /// Set when only the owner can do the step.
    #[serde(default)]
    pub needs_owner: Option<String>,
}

/// A person's change to one step before Accept; what is missing stays as it is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "gabriel/types.ts")]
pub struct StepEdit {
    pub n: u32,
    pub title: Option<String>,
    pub acceptance: Option<String>,
    pub dept: Option<String>,
    pub lane: Option<String>,
    /// Who does it: an agent's id, or `claude`.
    #[serde(default)]
    pub agent: Option<String>,
    /// The step goes.
    #[serde(default)]
    pub drop: bool,
}

/// The dry run: what Accept would open. An empty `id` means the planner refused (`errors` says why).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct PlanPreview {
    pub id: String,
    pub ask: String,
    pub repo: Option<String>,
    pub steps: Vec<PlanStep>,
    /// Indexes into `steps`, in the order they run.
    pub order: Vec<u32>,
    pub errors: Vec<String>,
}

/// One issue opened for a step.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct OpenedStep {
    pub n: u32,
    #[serde(rename = "ref")]
    #[ts(rename = "ref")]
    pub reference: String,
    #[serde(default)]
    pub needs_owner: Option<String>,
}

/// What Accept opened: the parent issue and one child per step.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct PlanOpened {
    pub parent: String,
    pub url: String,
    pub steps: Vec<OpenedStep>,
}

/// One child issue of a plan.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct ChildRow {
    #[serde(rename = "ref")]
    #[ts(rename = "ref")]
    pub reference: String,
    pub title: String,
    /// `closed`, `needs-owner`, `running`, `review`, `blocked` or `ready`.
    pub state: String,
    #[serde(default)]
    pub dept: String,
    #[serde(default)]
    pub sub: Option<String>,
    #[serde(default)]
    pub lane: String,
    #[serde(default)]
    pub blocked_by: Vec<String>,
}

/// How far a plan has got.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct PlanStatus {
    pub parent: String,
    pub closed: u32,
    pub total: u32,
    pub parent_closed: bool,
    pub children: Vec<ChildRow>,
}

/// What one step of a plan came to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "gabriel/types.ts")]
pub struct StepResult {
    #[serde(rename = "ref")]
    #[ts(rename = "ref")]
    pub reference: String,
    pub title: String,
    pub state: String,
    #[serde(default)]
    pub dept: Option<String>,
    /// There is an answer at all.
    pub answered: bool,
    /// The step's run finished.
    pub ok: bool,
    /// The whole answer is on this computer; else it is what the issue says, cut and masked.
    pub here: bool,
    pub text: String,
}

/// Every step's answer, for the chat to join into one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "gabriel/types.ts")]
pub struct PlanResults {
    pub parent: String,
    pub steps: Vec<StepResult>,
}

/// Where an accepted plan's run stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "kebab-case")]
pub enum RunState {
    Running,
    /// A step is done and the next one waits for a press.
    Waiting,
    Done,
    Failed,
    /// The step ran, and its acceptance does not hold yet.
    Held,
    /// Only the owner can do what is left.
    NeedsOwner,
    /// Another run on this computer has the plan's step.
    Busy,
    Blocked,
    Stopped,
}

/// The step a run is on, or was last on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct RunStep {
    #[serde(rename = "ref")]
    #[ts(rename = "ref")]
    pub reference: String,
    pub title: String,
    pub n: u32,
    pub lane: String,
}

/// An accepted plan as it runs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct PlanRun {
    pub parent: String,
    pub state: RunState,
    /// The newest step: the one started last, or the one the state is about.
    pub step: Option<RunStep>,
    /// The steps running now, two at most.
    pub steps: Vec<RunStep>,
    /// What the acceptance of a held step still lacks.
    pub missing: Vec<String>,
    /// The steps the state is about (the ones only the owner can do, or that wait for a verdict).
    pub refs: Vec<String>,
    pub reason: Option<String>,
}

/// What became of "change step 3": the step's issue holds it, or why not (`running`, `closed`, `review`, `missing`, `private`, `github`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct StepChange {
    pub ok: bool,
    #[serde(default)]
    pub reason: Option<String>,
}

impl PlanRun {
    pub(super) fn of(parent: &str, state: RunState) -> Self {
        Self { parent: parent.to_owned(), state, step: None, steps: Vec::new(), missing: Vec::new(), refs: Vec::new(), reason: None }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum GabrielError {
    #[error("the ask must be 1 to 4000 characters")]
    BadAsk,
    #[error("the repo is not a valid name")]
    BadRepo,
    #[error("the plan id is invalid")]
    BadId,
    #[error("the plan reference is invalid")]
    BadParent,
    #[error("that plan is gone; ask again")]
    NoPlan,
    #[error("kun has no planner here ({0})")]
    NoPlanner(String),
    #[error("node is not installed")]
    NoNode,
    #[error("could not start the planner: {0}")]
    Spawn(String),
    #[error("the planner took longer than {0} seconds and was stopped")]
    Timeout(u64),
    #[error("the planner failed: {0}")]
    Failed(String),
    #[error("the planner answered something unreadable: {0}")]
    Parse(String),
    #[error("your profile reads code and does not change it, so a plan's steps cannot run here")]
    ReadOnly,
    #[error("could not find the home folder")]
    NoHome,
    #[error("{0}")]
    Io(#[from] io::Error),
}

impl Serialize for GabrielError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
