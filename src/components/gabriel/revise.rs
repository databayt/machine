//! revise — a change to a plan before it is accepted: the person's edits go into the saved steps, and kun checks them like the planner's own.

use std::{collections::HashMap, fs, future::Future, path::Path};

use serde_json::Value;

use super::{
    parse::{Parsed, parse_preview},
    plans::{Saved, load_plan, new_id, save_over, write_atomic},
    run::explain,
    types::{GabrielError, PlanPreview, StepEdit},
    validation::plan_args,
};

/// The steps after `edits`. A dropped step's own dependencies pass to the steps that waited for it, and the numbers close up.
/// Another department takes its own formula and tool: those of the old one go.
pub(super) fn edited(raw: &Value, edits: &[StepEdit]) -> Result<Value, GabrielError> {
    let bad = || GabrielError::Parse("the saved plan has no such step".into());
    let mut steps: Vec<Value> = raw.as_array().ok_or_else(bad)?.clone();
    for e in edits {
        let step = (e.n as usize).checked_sub(1).and_then(|i| steps.get_mut(i)).and_then(Value::as_object_mut).ok_or_else(bad)?;
        for (key, value) in [("title", &e.title), ("acceptance", &e.acceptance), ("lane", &e.lane), ("agent", &e.agent)] {
            if let Some(v) = value {
                step.insert(key.into(), v.trim().into());
            }
        }
        // Another agent only reads: a step that now changes something is Claude's.
        if step.get("lane").and_then(Value::as_str).is_none_or(|l| !matches!(l, "lookup" | "research")) {
            step.remove("agent");
        }
        if let Some(d) = &e.dept {
            step.insert("dept".into(), d.as_str().into());
            for key in ["sub", "formula", "tool"] {
                step.remove(key);
            }
        }
    }
    let gone: Vec<usize> = edits.iter().filter(|e| e.drop).map(|e| e.n as usize).collect();
    let deps = |i: usize| -> Vec<usize> {
        let list = steps.get(i.wrapping_sub(1)).and_then(|s| s["depends_on"].as_array());
        list.map(|a| a.iter().filter_map(|d| d.as_u64().or_else(|| d.as_str()?.parse().ok())).filter_map(|d| usize::try_from(d).ok()).collect()).unwrap_or_default()
    };
    let kept: Vec<usize> = (1..=steps.len()).filter(|n| !gone.contains(n)).collect();
    let number: HashMap<usize, usize> = kept.iter().enumerate().map(|(i, n)| (*n, i + 1)).collect();
    let out = kept.iter().map(|n| {
        let (mut open, mut seen, mut after) = (deps(*n), Vec::new(), Vec::new());
        while let Some(d) = open.pop() {
            if seen.contains(&d) {
                continue;
            }
            seen.push(d);
            match number.get(&d) {
                Some(now) => after.push(*now),
                None => open.extend(deps(d)),
            }
        }
        after.sort_unstable();
        let mut step = steps[n - 1].clone();
        if let Some(s) = step.as_object_mut() {
            s.insert("depends_on".into(), after.into());
        }
        step
    });
    Ok(Value::Array(out.collect()))
}

/// Applies the edits and lets kun check the result (a dry run of the steps file: no model, nothing opened). A plan kun refuses comes
/// back as its errors with an empty `id`, and the saved one stays as it was.
pub(super) async fn revise<F, Fut>(dir: &Path, id: &str, edits: &[StepEdit], run: F) -> Result<PlanPreview, GabrielError>
where
    F: FnOnce(Vec<String>) -> Fut,
    Fut: Future<Output = Result<(String, String, bool), GabrielError>>,
{
    let Saved { ask, repo, raw } = load_plan(dir, id)?;
    let raw = edited(&raw, edits)?;
    let file = dir.join(format!("{}.edit.json", new_id()));
    write_atomic(&file, &serde_json::to_vec(&raw).map_err(|e| GabrielError::Parse(e.to_string()))?)?;
    let ran = run(plan_args(&ask, repo.as_deref(), true, Some(&file))).await;
    let _ = fs::remove_file(&file);
    let (stdout, stderr, ok) = ran?;
    let Parsed { mut preview, .. } = explain(parse_preview(&stdout), &stdout, &stderr, ok)?;
    preview.ask.clone_from(&ask);
    preview.repo.clone_from(&repo);
    if preview.errors.is_empty() {
        save_over(dir, id, &Saved { ask, repo, raw })?;
        id.clone_into(&mut preview.id);
    }
    Ok(preview)
}

#[cfg(test)]
#[path = "revise_test.rs"]
mod tests;
