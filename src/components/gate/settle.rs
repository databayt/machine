//! The task of a gate that was changed after it was read, and the gate and task of a text Rust could not read.
//!
//! The page's `settleTask` (gate/task.ts) and the `plainGate` and `plainTask` of `prepare` (gate/prepare.ts); the
//! first is equal to the page's case by case in `settle.fixture.json`.

use super::facts::CategoryFacts;
use crate::intent::read::{Gate, HAND_PICKED, Scores, TaskDepartment, TaskFormula, TaskRepo, TaskSource, TaskSpec};

/// The task with the gate's own department, original and corrected text put on it, the way `buildTask` did: the department the
/// front layer placed, the text kept as the person's words (references block and all), the department of a reply.
#[must_use]
pub fn settle_task(mut task: TaskSpec, raw: &str, corrected: &str, dept: Option<&str>, used_dept: &str) -> TaskSpec {
    let hand_picked = format!("{HAND_PICKED}{used_dept}, the one picked by hand, because the words did not decide");
    let mut rest: Vec<String> = task.assumptions.into_iter().filter(|a| !a.starts_with(HAND_PICKED)).collect();
    for s in &mut task.sources {
        if s.kind == "department" {
            *s = TaskSource { kind: "department".to_owned(), value: Some(used_dept.to_owned()), authority: if dept.is_none() { "selected" } else { "inferred" } };
        }
    }
    raw.clone_into(&mut task.original);
    corrected.clone_into(&mut task.corrected);
    task.department = TaskDepartment { id: used_dept.to_owned(), sub: task.department.sub, by: if dept.is_none() { "selected" } else { "words" } };
    if dept.is_none() {
        rest.insert(0, hand_picked);
    }
    task.assumptions = rest;
    task
}

/// What the gate says when Rust could not read the text: the plain words, the selected department, nothing placed, nothing missing.
#[must_use]
pub fn plain_gate(raw: &str, corrected: &str, source: &str, selected_dept: &str, repo: Option<&str>) -> Gate {
    Gate {
        source: source.to_owned(),
        raw: raw.to_owned(),
        corrected: corrected.to_owned(),
        fixes: Vec::new(),
        dept: None,
        used_dept: selected_dept.to_owned(),
        score: 0.0,
        margin: 0.0,
        why: Vec::new(),
        route: None,
        mode: None,
        agent: None,
        lane: None,
        skills: Vec::new(),
        repo: repo.map(str::to_owned),
        work_repo: repo.filter(|r| !r.is_empty()).map(str::to_owned),
        repo_named: None,
        formula: None,
        sub: None,
        // Nothing was read, so nothing is asked of the front layer or the refine: the send is the person's words as they are.
        loose: false,
        act: false,
        scores: Scores::default(),
    }
}

/// The task of a plain gate: what the person typed, the department they selected, and what they attached.
#[must_use]
pub fn plain_task(g: &Gate, id: &str, attachments: &[String]) -> TaskSpec {
    let mut sources = vec![
        TaskSource { kind: g.source.clone(), value: None, authority: "explicit" },
        TaskSource { kind: "department".to_owned(), value: Some(g.used_dept.clone()), authority: "selected" },
    ];
    sources.extend(attachments.iter().map(|a| TaskSource { kind: "attachment".to_owned(), value: Some(a.clone()), authority: "provided" }));
    TaskSpec {
        version: 1,
        id: id.to_owned(),
        original: g.raw.clone(),
        corrected: g.corrected.clone(),
        refined: None,
        sources,
        department: TaskDepartment { id: g.used_dept.clone(), sub: None, by: "selected" },
        repo: TaskRepo { working: g.work_repo.clone(), named: None, mismatch: false },
        category: None,
        formula: TaskFormula { id: None, by: "pack" },
        assumptions: Vec::new(),
        missing: Vec::new(),
        act: false,
    }
}

fn strings(v: Option<&serde_json::Value>) -> Vec<String> {
    v.and_then(serde_json::Value::as_array).map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_owned)).collect()).unwrap_or_default()
}

/// The category the task names, as the file holds it (its deliverable and acceptance lines): the page's `categoryOf`.
#[must_use]
pub fn category_of(task: &TaskSpec, file: &serde_json::Value) -> Option<CategoryFacts> {
    let id = &task.category.as_ref()?.id;
    file.get("categories")?
        .as_array()?
        .iter()
        .find(|c| c.get("id").and_then(serde_json::Value::as_str).is_some_and(|i| !i.is_empty() && i == id))
        .map(|c| CategoryFacts { deliverable: strings(c.get("deliverable")), acceptance: strings(c.get("acceptance")) })
}
