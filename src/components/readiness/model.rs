//! readiness — the types: kun's catalog, the state file, the run stream and what the page lists.
//!
//! The catalog (`<kun>/.claude/machine/readiness.json`) and the runner's NDJSON are kun's contract;
//! every field the page does not need is optional here so a newer kun never breaks an older app.

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use ts_rs::TS;

/// Text in both languages.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct Localized {
    #[serde(default)]
    pub ar: String,
    #[serde(default)]
    pub en: String,
}

/// One stage of the road from joining the org to a fully configured computer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct Stage {
    pub id: String,
    pub title: Option<Localized>,
}

impl<'de> Deserialize<'de> for Stage {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Raw {
            Id(String),
            Full {
                id: String,
                #[serde(default)]
                title: Option<Localized>,
            },
        }
        Ok(match Raw::deserialize(d)? {
            Raw::Id(id) => Self { id, title: None },
            Raw::Full { id, title } => Self { id, title },
        })
    }
}

/// How the probe runs; `probe` is the id of one of the runner's checks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "readiness/types.ts")]
pub struct Check {
    #[serde(default)]
    pub probe: String,
    #[serde(default)]
    pub timeout_s: u32,
}

/// What a person can do about a failing step.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "readiness/types.ts")]
pub enum FixKind {
    /// The runner fixes it.
    Auto,
    /// A command the person runs in Terminal.
    Terminal,
    /// A page the person opens.
    Link,
    /// A message to an owner who does it.
    Request,
    /// Read-and-confirm: the person reads the guide and says it is done (`readiness_ack`). Never
    /// run by Heal or Install everything.
    Ack,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct Fix {
    pub kind: FixKind,
    #[serde(default)]
    pub cmd: Option<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub message: Option<String>,
}

/// A short "how to do this" for a step, in both languages. `en` and `ar` are Markdown; `doc` and
/// `video` are optional links to read or watch more.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct Guide {
    #[serde(default)]
    pub en: String,
    #[serde(default)]
    pub ar: String,
    #[serde(default)]
    pub doc: Option<String>,
    #[serde(default)]
    pub video: Option<String>,
}

/// How a step is taken off a computer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "readiness/types.ts")]
pub enum UninstallKind {
    /// The runner removes it.
    Auto,
    /// A command the person runs in Terminal; the runner never runs it.
    Terminal,
}

/// What removing a step means. The whole field is absent when a step cannot be uninstalled.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct Uninstall {
    pub kind: UninstallKind,
    #[serde(default)]
    pub cmd: String,
    /// Removing it breaks the computer's way of working: always handed to the person.
    #[serde(default)]
    pub keystone: bool,
}

/// A recurring update the `--maintain` run applies.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct Update {
    #[serde(default)]
    pub cmd: String,
    #[serde(default)]
    pub cadence: String,
    #[serde(default)]
    pub auto: bool,
}

/// How much a gate step matters: a missing core step blocks contributing, a missing extra does not.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "readiness/types.ts")]
pub enum GateTier {
    Core,
    Extra,
}

/// `"core"`, `"extra"`, `true` (core), `false` or nothing (not a gate step); a tier a newer kun
/// invented counts as core, the safe side.
fn tier_or_bool<'de, D: Deserializer<'de>>(d: D) -> Result<Option<GateTier>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Raw {
        Flag(bool),
        Name(String),
    }
    Ok(match Option::<Raw>::deserialize(d)? {
        None | Some(Raw::Flag(false)) => None,
        Some(Raw::Name(n)) if n.eq_ignore_ascii_case("extra") => Some(GateTier::Extra),
        Some(Raw::Name(n)) if n.is_empty() || n.eq_ignore_ascii_case("none") => None,
        Some(Raw::Flag(true) | Raw::Name(_)) => Some(GateTier::Core),
    })
}

/// Who finishes a step: `silent` the runner alone, `page` a sign-in page in the app, `request` Abdout,
/// `person` something only the person can do (an OS prompt, a download). A kind a newer kun invented
/// reads as `person`, the safe side: it is shown to the person, never run.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "readiness/types.ts")]
pub enum StepKind {
    Silent,
    Page,
    Request,
    #[serde(other)]
    Person,
}

/// The errand a `request` step files: kun's `request` field, `{type, workspace?}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct StepRequest {
    #[serde(rename = "type")]
    #[ts(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub workspace: Option<String>,
}

/// What a silent step turns into when the runner could not finish it (`github.ssh` falls back to a
/// `github-device` page): the same card fields as the step itself.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct StepFallback {
    pub kind: StepKind,
    #[serde(default)]
    pub task: Option<String>,
    #[serde(default)]
    pub tasks: Vec<String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub request: Option<StepRequest>,
    #[serde(default)]
    pub deeplink: Option<String>,
}

/// One thing that must be true for a computer to be ready.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct Step {
    pub id: String,
    pub stage: String,
    #[serde(default)]
    pub title: Localized,
    /// Empty or `*` means every OS (`mac`, `linux`, `win`).
    #[serde(default)]
    pub os: Vec<String>,
    /// Empty or `*` means every department.
    #[serde(default)]
    pub departments: Vec<String>,
    /// Empty or `*` means every role (`engineer`, `member`).
    #[serde(default)]
    pub roles: Vec<String>,
    #[serde(default)]
    pub after: Vec<String>,
    /// Only a person can do it.
    #[serde(default)]
    pub human: bool,
    #[serde(default)]
    pub check: Option<Check>,
    #[serde(default)]
    pub fix: Option<Fix>,
    #[serde(default)]
    pub update: Option<Update>,
    #[serde(default)]
    pub uninstall: Option<Uninstall>,
    /// How to do the step, shown above its fix. Absent in older catalogs.
    #[serde(default)]
    pub guide: Option<Guide>,
    /// Who finishes the step (catalog v11); absent in older catalogs, which keep the old fix buttons.
    #[serde(default)]
    pub kind: Option<StepKind>,
    /// A sign-in page task (`scripts/web/tasks/<id>.js`) for a `page` step.
    #[serde(default)]
    pub task: Option<String>,
    /// Several tasks a `page` step walks in turn (the key steps).
    #[serde(default)]
    pub tasks: Vec<String>,
    /// A plain page for a `page` step with no adapter.
    #[serde(default)]
    pub url: Option<String>,
    /// The errand a `request` step files.
    #[serde(default)]
    pub request: Option<StepRequest>,
    /// A `person` step's link: an https page, `x-apple.systempreferences:…` or `kun://…`.
    #[serde(default)]
    pub deeplink: Option<String>,
    /// What a silent step becomes when the runner could not finish it.
    #[serde(default)]
    pub fallback: Option<StepFallback>,
    /// The doctor's tier for the step: `core` must pass before this person contributes, `extra`
    /// only turns the level orange. Catalogs written before tiers say `true`, which reads as core.
    #[serde(default, deserialize_with = "tier_or_bool")]
    pub gate: Option<GateTier>,
    /// When present, the gate applies only to people in one of these departments.
    #[serde(default, rename = "gateFor")]
    pub gate_for: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "readiness/types.ts")]
pub struct Catalog {
    #[serde(default)]
    #[ts(type = "string | number | null")]
    pub version: Value,
    #[serde(default)]
    pub stages: Vec<Stage>,
    #[serde(default)]
    pub steps: Vec<Step>,
}

pub use super::model_run::{
    Mode, ReadinessState, ReadinessView, RunEvent, RunSummary, StateStep, StepStatus, StepView,
};
pub use super::model_view::{
    AgentToolRow, CardHealth, CardKind, CardLevel, CardMissing, FixOutcome, GateBeat, GateLevel,
    GateView, Handoff, ReadinessBeat, ReadinessError, StepNote, UninstallOutcome,
};
