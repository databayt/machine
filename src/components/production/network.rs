//! The video line as one graph (`video-network.mjs --json`) and which of its tools are ready on this computer
//! (`video-tools.mjs list --json`), for the Network tab. Both are kun's scripts; the app only checks the shape.

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

/// The graph script and the tools script, relative to `<kun>/.claude/scripts`.
pub(super) const NETWORK_SCRIPT: &str = "video-network.mjs";
pub(super) const TOOLS_SCRIPT: &str = "video-tools.mjs";

/// A paid tool and whether it is set up on this computer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "production/types.ts")]
pub struct ToolReady {
    pub id: String,
    pub ready: bool,
}

/// The graph when it has the two parts the map needs (the stage list and the routes); nothing otherwise.
#[must_use]
pub fn check_graph(v: &Value) -> Option<&Value> {
    (v.get("stages").is_some_and(Value::is_array) && v.get("routes").is_some_and(Value::is_object)).then_some(v)
}

/// `video-tools.mjs list --json` (the tools that cost money): ready only for the status `ready`. Rows with no id are dropped.
#[must_use]
pub fn parse_tools(raw: &Value) -> Vec<ToolReady> {
    let Some(rows) = raw.as_array() else { return Vec::new() };
    rows.iter()
        .filter_map(|r| {
            let id = r.get("id")?.as_str().filter(|s| !s.trim().is_empty())?;
            Some(ToolReady { id: id.to_owned(), ready: r.get("status").and_then(Value::as_str) == Some("ready") })
        })
        .collect()
}
