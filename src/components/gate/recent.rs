//! The last runs the ledger kept a trace of, for the chat network in Docs: read only, and for this computer's page only.

use serde::Serialize;
use serde_json::{Value, json};

use super::entries::{Entry, Line};

/// How many runs the page is offered.
pub(super) const RECENT: usize = 10;

/// One finished run: its words, what the ledger line knows, and its trace without the long lists.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RecentRun {
    pub id: String,
    pub ts: String,
    pub source: String,
    pub raw: String,
    pub intent: Option<String>,
    pub refined: bool,
    pub outcome: String,
    pub trace: Value,
}

/// The trace as the map needs it: the tools by name only (a summary can hold a path or a query), and not every tool the run
/// was offered.
fn light(mut trace: Value) -> Value {
    if let Some(t) = trace.as_object_mut() {
        t.remove("init");
        let names: Vec<Value> = t.get("tools").and_then(Value::as_array).map(|all| all.iter().filter_map(|x| x.get("name")).map(|n| json!({ "name": n })).collect()).unwrap_or_default();
        t.insert("tools".to_owned(), Value::Array(names));
    }
    trace
}

/// The last `most` runs with a trace, newest first. A trace whose prompt is not in the ledger is left out.
#[must_use]
pub(super) fn recent(entries: Vec<Entry>, most: usize) -> Vec<RecentRun> {
    let mut lines: std::collections::HashMap<String, Line> = std::collections::HashMap::new();
    let mut runs = Vec::new();
    for entry in entries {
        match entry {
            Entry::Line(line) => {
                lines.entry(line.id.clone()).or_insert(line);
            }
            Entry::Finish { id, outcome, trace: Some(trace), .. } if trace.is_object() => {
                runs.retain(|(other, _, _): &(String, String, Value)| *other != id);
                runs.push((id, outcome, trace));
            }
            _ => {}
        }
    }
    runs.into_iter()
        .rev()
        .filter_map(|(id, outcome, trace)| {
            let line = lines.remove(&id)?;
            Some(RecentRun { id, ts: line.ts, source: line.source, raw: line.raw, intent: line.intent, refined: line.refined, outcome, trace: light(trace) })
        })
        .take(most)
        .collect()
}

#[cfg(test)]
#[path = "recent_test.rs"]
mod tests;
