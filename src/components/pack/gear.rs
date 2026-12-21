//! pack — the bundled settings menus (`gear.fixture.json`, written by `pnpm gear:copy` from kun's own `station.mjs settings`).
//! Every computer opens a department's settings menu, also one with no Node, an old Node (kun#503: on Node older than 22 the
//! script prints nothing) or no kun folder: then the copy answers, marked `"bundled": true` with the reason in `"why"`. It is the
//! menu with no film open, so a film's own current choices are never taken from it, and a live answer always wins.

use serde_json::{Value, json};

use super::types::PackError;

/// `{"<dept>": <the station's answer>}`.
pub(super) const GEAR: &str = include_str!("gear.fixture.json");

/// One department's bundled menu; `None` for a department the copy does not know or text that is not the copy.
pub(super) fn bundled(bundle: &str, dept: &str) -> Option<Value> {
    let doc = serde_json::from_str::<Value>(bundle).ok()?.get_mut(dept)?.take();
    has_tabs(&doc).then_some(doc)
}

/// Whether a menu has at least one tab (an old Node answers a menu with none).
pub(super) fn has_tabs(doc: &Value) -> bool {
    doc.get("tabs").and_then(Value::as_array).is_some_and(|t| !t.is_empty())
}

/// What the app answers after the live ask: the live menu when it has tabs; the bundled one when the live ask failed, or answered a menu with
/// no tabs, and no film was asked. "No settings" is the department's own answer and stays one; a failure with a film open stays a failure.
pub(super) fn settle(live: Result<Value, PackError>, dept: &str, project: Option<&str>, bundle: &str) -> Result<Value, PackError> {
    let film = project.is_some_and(|p| !p.is_empty());
    let why = match &live {
        Ok(v) if film || has_tabs(v) => return live,
        Ok(_) => "the station answered a menu with no tabs (Node older than 22?)".to_owned(),
        Err(PackError::Station(m)) if m.contains("no settings") => return live,
        Err(_) if film => return live,
        Err(e) => e.to_string(),
    };
    let Some(mut doc) = bundled(bundle, dept) else { return live };
    tracing::warn!("settings menu of {dept} answered from the bundled copy: {why}");
    doc["bundled"] = json!(true);
    doc["why"] = json!(why);
    Ok(doc)
}

#[cfg(test)]
#[path = "gear_test.rs"]
mod tests;
