use std::io;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::driver::{DriverKind, PermissionMode};

use super::health;

#[derive(Debug, thiserror::Error)]
pub enum PackError {
    #[error("department name is invalid")]
    BadName,
    #[error("could not find the home folder")]
    NoHome,
    #[error("no pack for `{0}` (expected {1})")]
    Missing(String, String),
    #[error("{0}: {1}")]
    Io(String, io::Error),
    #[error("repo name is invalid: {0}")]
    BadRepo(String),
    #[error("{0}")]
    Profile(String),
    #[error("this department has no route `{0}`")]
    UnknownRoute(String),
    #[error("{0}")]
    Station(String),
}

impl Serialize for PackError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// A one-tap prompt shown under the greeting.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
pub struct QuickAction {
    /// The action's id in the pack (`video.edit.reel`), when it has one: the station log's key.
    pub id: Option<String>,
    pub label_ar: String,
    pub label_en: String,
    pub prompt: String,
    /// One or two lines saying what the action does, per language (the menu's workflow cards).
    #[serde(default)]
    pub description_en: String,
    #[serde(default)]
    pub description_ar: String,
    /// Repos this starter belongs to; empty = shown for any repo.
    #[serde(default)]
    pub repos: Vec<String>,
    /// The route (`pack.json` `routes[].id`) this action runs in; none = the pack's default.
    pub route: Option<String>,
    /// Sub-departments this action belongs to; empty = any. The station ranks by it.
    #[serde(default)]
    pub subs: Vec<String>,
    /// Blocks this action belongs to; empty = any.
    #[serde(default)]
    pub blocks: Vec<String>,
    /// Words that make the action relevant (issue labels, keywords); empty = none.
    #[serde(default)]
    pub triggers: Vec<String>,
}

/// A named place a home prompt runs: permission mode, model, effort, agent and an instruction
/// appended to every prompt sent through it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
pub struct Route {
    pub id: String,
    pub label_ar: String,
    pub label_en: String,
    pub description_ar: String,
    pub description_en: String,
    pub icon: Option<String>,
    /// `"plan"` or `"auto"`: Claude's permission mode for the run.
    pub mode: String,
    /// The engine lane the route runs in (`engine.json` `lanes`); its model and effort win over the route's own.
    pub lane: Option<String>,
    /// The model the run uses: the lane's when it resolves, else the route's own.
    pub model: Option<String>,
    pub effort: Option<String>,
    pub agent: Option<String>,
    /// Appended to the prompt as `\n\n<suffix>`; empty when none.
    pub suffix: String,
}

impl Route {
    /// The route's permission mode as the driver takes it.
    #[must_use]
    pub fn permission(&self) -> PermissionMode {
        PermissionMode::parse(Some(&self.mode))
    }
}

/// The pack's fixed frame, `formula.en`: the headings every finished prompt uses.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Formula {
    pub ar: String,
    pub en: String,
}

/// The words that route a request to the department, per language.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Keywords {
    pub en: Vec<String>,
    pub ar: Vec<String>,
}

/// Where a department's or a formula's data lives: `own` (the default) is shared work, `private` is client
/// data or secrets and runs only on Claude with the person's own sign-in: free models, other code agents
/// and web seats get own-data work only.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(rename_all = "lowercase")]
pub enum DataClass {
    #[default]
    Own,
    Private,
}

impl DataClass {
    /// `private` is private; anything else, or nothing, is own.
    pub(super) fn from_pack(raw: Option<&str>) -> Self {
        if raw == Some("private") { Self::Private } else { Self::Own }
    }
}

/// A sub-department: it sits under one of the eight departments (`subs` in the parent's pack.json).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
pub struct Sub {
    pub name: String,
    pub title: String,
    pub title_ar: Option<String>,
    /// The sub a department opens on when none was remembered (`"default": true` in the pack); false when absent.
    /// More than one is read as the first; a department with none keeps its "All of ..." row.
    pub default: bool,
    /// The agent a non-plan turn runs as when this sub is selected (`agent` in the pack's sub); absent = the sub's name.
    pub agent: Option<String>,
}

/// What the UI shows about a department's pack.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
pub struct PackInfo {
    pub department: String,
    pub title_ar: String,
    pub title_en: String,
    pub default_driver: Option<DriverKind>,
    /// The fallback home options when the station's board is empty.
    pub quick_actions: Vec<QuickAction>,
    /// The pack's frame for a finished prompt (`formula`).
    pub formula: Option<Formula>,
    /// The lead agent (`lead`), the produce-style line (`line`) and the guard agent (`guard`).
    pub lead: Option<String>,
    pub line: Option<String>,
    pub guard: Option<String>,
    pub keywords: Keywords,
    /// Rules every prompt of the department carries.
    pub constraints: Vec<String>,
    /// Things refine reads first, one per entry (`gather`).
    pub gather: Vec<String>,
    /// Where a home prompt can run, in the pack's order (at most [`MAX_ROUTES`]).
    pub routes: Vec<Route>,
    /// The route the home selector starts on: the pack's choice when it exists, else the first.
    pub default_route: Option<String>,
    /// The pack's data class (`data` in pack.json).
    pub data: DataClass,
    /// What the pack itself says, whatever the data policy: it decides where a record may be WRITTEN (a private repo, a note).
    pub records: DataClass,
}

/// One turn type's Claude settings from `pack.json` `run`; every field is optional.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RunSpec {
    pub model: Option<String>,
    pub effort: Option<String>,
    pub agent: Option<String>,
}

/// The pack's `run` block: `plan` for plan-mode turns, `work` for the rest.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RunMeta {
    pub plan: Option<RunSpec>,
    pub work: Option<RunSpec>,
}

/// A pack's titles, quick actions and skill names: what profiles and the UI read.
#[derive(Debug, Clone, Default)]
pub struct PackMeta {
    pub title_ar: Option<String>,
    pub title_en: Option<String>,
    pub quick_actions: Vec<QuickAction>,
    /// The sub-departments, in the pack's order.
    pub subs: Vec<Sub>,
    pub skills: Vec<String>,
    pub default_driver: Option<DriverKind>,
    /// Home card ids, in the pack's order.
    pub cards: Vec<String>,
    /// The repos this department works in, in the pack's order.
    pub repos: Vec<String>,
    /// Extra folders the pack asks for, as written (`~/media`); resolve with [`pack_dirs`].
    pub dirs: Vec<String>,
    /// The turn timeout the pack asks for, clamped to [`MIN_TIMEOUT_SECS`]..=[`MAX_TIMEOUT_SECS`].
    pub timeout_secs: Option<u32>,
    /// The health check and fix the pack declares, if any (validated when run, see `health.rs`).
    pub health: Option<health::HealthSpec>,
    /// Model, effort and agent the pack picks for its Claude turns.
    pub run: Option<RunMeta>,
    /// Named run routes (validated), at most [`MAX_ROUTES`]; derived from `run` when none are declared.
    pub routes: Vec<Route>,
    /// The route a request without one uses: `defaultRoute` when it exists, else the first.
    pub default_route: Option<String>,
    /// The lead agent, the produce-style line and the guard agent (names, validated).
    pub lead: Option<String>,
    pub line: Option<String>,
    pub guard: Option<String>,
    /// The catalog MCP servers the pack opts into (names, validated); none for most departments.
    pub mcp: Vec<String>,
    pub keywords: Keywords,
    /// Rules every prompt of the department carries.
    pub constraints: Vec<String>,
    /// Things refine reads first; each is one thing to read.
    pub gather: Vec<String>,
    /// The pack's data class; a formula may say otherwise ([`formula_data`]).
    pub data: DataClass,
    /// What the pack itself says, whatever the data policy: it decides where a record may be WRITTEN (a private repo, a note).
    pub records: DataClass,
}

/// One formula for the slash menu: its words and icon, no body.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
pub struct FormulaMeta {
    /// The formula id, e.g. `video.production.plan`.
    pub id: String,
    pub label_en: String,
    pub label_ar: String,
    /// `when.intent`: one line on when the formula is the right one.
    pub intent: String,
    /// A lucide icon name, when the header names one.
    pub icon: Option<String>,
    /// `when.stage`: the film stage the formula works, when it works one (the stage rows of the production line).
    pub stage: Option<String>,
}
