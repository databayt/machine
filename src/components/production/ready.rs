//! The Tools tab's readiness rows (`produce readiness --json`), drawn as they come: what is wrong first.

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

/// One check of the line's tools and machine: `level` is kun's word (`ok`, `warn`, `fail`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "production/types.ts")]
pub struct ReadyRow {
    pub name: String,
    pub level: String,
    pub critical: bool,
    pub detail: String,
    /// The command that fixes it, to copy.
    pub fix: Option<String>,
}

fn text(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(str::to_owned)
}

/// Failures first, then warnings, then the rest that is not ok, then ok; a critical row before the others of its level.
fn rank(r: &ReadyRow) -> (u8, bool) {
    let level = match r.level.as_str() {
        "fail" => 0,
        "warn" => 1,
        "ok" => 3,
        _ => 2,
    };
    (level, !r.critical)
}

/// The rows of `{ rows: [...] }` (or a bare list). A row with no name is dropped; nothing when the shape is not that.
#[must_use]
pub fn parse_readiness(raw: &Value) -> Vec<ReadyRow> {
    let Some(items) = raw.get("rows").unwrap_or(raw).as_array() else { return Vec::new() };
    let mut rows: Vec<ReadyRow> = items
        .iter()
        .filter_map(|r| {
            Some(ReadyRow {
                name: text(r, "name")?,
                level: text(r, "level").unwrap_or_else(|| "ok".to_owned()),
                critical: r.get("critical").and_then(Value::as_bool).unwrap_or(false),
                detail: text(r, "detail").unwrap_or_default(),
                fix: text(r, "fix"),
            })
        })
        .collect();
    rows.sort_by_key(rank);
    rows
}
