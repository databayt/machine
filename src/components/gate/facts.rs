//! What the prompt builders read of a gate, a task and a pack: small owned views with every field optional, so the
//! fixtures (written in the page's JSON) and the live types both reach them, and a field they do not use is ignored.

use serde::Deserialize;

use super::types::GatePack;
use crate::intent::read::{Gate, TaskSpec};

/// The words of a pack's formula, English and Arabic.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct FormulaText {
    pub en: String,
    pub ar: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct RouteFacts {
    pub id: String,
    pub mode: String,
    pub agent: Option<String>,
    pub lane: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct FormulaFacts {
    pub id: String,
    pub route: Option<String>,
    pub body: String,
}

/// A department's pack as the prompt and the front layer read it.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct PackFacts {
    pub department: String,
    pub lead: Option<String>,
    pub formula: Option<FormulaText>,
    pub constraints: Vec<String>,
    pub routes: Vec<RouteFacts>,
    pub formulas: Vec<FormulaFacts>,
}

impl From<&GatePack> for PackFacts {
    fn from(p: &GatePack) -> Self {
        Self {
            department: p.info.department.clone(),
            lead: p.info.lead.clone(),
            formula: p.info.formula.as_ref().map(|f| FormulaText { en: f.en.clone(), ar: f.ar.clone() }),
            constraints: p.info.constraints.clone(),
            routes: p.info.routes.iter().map(|r| RouteFacts { id: r.id.clone(), mode: r.mode.clone(), agent: r.agent.clone(), lane: r.lane.clone() }).collect(),
            formulas: p.formulas.iter().map(|f| FormulaFacts { id: f.id.clone(), route: f.route.clone(), body: f.body.clone() }).collect(),
        }
    }
}

/// The department's pack among `packs`.
#[must_use]
pub fn pack_for<'a>(packs: &'a [PackFacts], dept: &str) -> Option<&'a PackFacts> {
    packs.iter().find(|p| p.department == dept)
}

/// What a prompt says about the message.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct GateFacts {
    pub corrected: String,
    pub used_dept: String,
    pub route: Option<String>,
    pub lane: Option<String>,
    pub repo: Option<String>,
    pub work_repo: Option<String>,
    pub repo_named: Option<String>,
    pub skills: Vec<String>,
    pub formula: Option<String>,
}

impl From<&Gate> for GateFacts {
    fn from(g: &Gate) -> Self {
        Self {
            corrected: g.corrected.clone(),
            used_dept: g.used_dept.clone(),
            route: g.route.clone(),
            lane: g.lane.clone(),
            repo: g.repo.clone(),
            work_repo: g.work_repo.clone(),
            repo_named: g.repo_named.clone(),
            skills: g.skills.clone(),
            formula: g.formula.clone(),
        }
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct MissingFacts {
    pub label: String,
}

/// What a prompt says about the task: what was assumed and what is missing.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct TaskFacts {
    pub assumptions: Vec<String>,
    pub missing: Vec<MissingFacts>,
}

impl From<&TaskSpec> for TaskFacts {
    fn from(t: &TaskSpec) -> Self {
        Self { assumptions: t.assumptions.clone(), missing: t.missing.iter().map(|m| MissingFacts { label: m.label.clone() }).collect() }
    }
}

/// A category's result lines.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct CategoryFacts {
    pub deliverable: Vec<String>,
    pub acceptance: Vec<String>,
}
