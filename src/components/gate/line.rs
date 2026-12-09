//! The ledger line a send writes: the page's `newLine` (gate/pure.ts), equal to it case by case in `line.fixture.json`.

use super::ledger::{Line, Stages};
use crate::intent::read::Gate;

/// What a line carries besides the gate.
#[derive(Debug, Clone, Default)]
pub struct LineExtras<'a> {
    pub id: &'a str,
    pub enhanced: &'a str,
    pub category: Option<&'a str>,
    pub assumptions: &'a [String],
    pub refined: bool,
    pub stages: Option<Stages>,
}

/// The line `record` takes: `ts` and `hash` stay empty, `record` stamps them.
#[must_use]
pub fn new_line(g: &Gate, x: &LineExtras<'_>) -> Line {
    let work = g.work_repo.as_deref().filter(|w| !w.is_empty());
    let named = g.repo_named.as_deref().filter(|n| !n.is_empty());
    let mismatch = work.is_some() && named.is_some() && named != work;
    Line {
        id: x.id.to_owned(),
        source: g.source.clone(),
        raw: g.raw.clone(),
        corrected: g.corrected.clone(),
        enhanced: x.enhanced.to_owned(),
        dept: Some(g.used_dept.clone()).filter(|d| !d.is_empty()),
        score: g.score,
        margin: g.margin,
        route: g.route.clone(),
        agent: g.agent.clone(),
        lane: g.lane.clone(),
        skills: g.skills.clone(),
        repo: g.repo.clone(),
        formula: g.formula.clone(),
        sub: g.sub.clone(),
        category: x.category.map(str::to_owned),
        assumptions: x.assumptions.to_vec(),
        repo_named: if mismatch { g.repo_named.clone() } else { None },
        refined: x.refined,
        outcome: "pending".to_owned(),
        stages: x.stages.clone(),
        ..Line::default()
    }
}
