//! `pool_ledger` — `~/.claude/state/harvest.json` as Machine reads it: every field lenient, so a
//! ledger from an older or newer `harvest.mjs` still loads.

use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    time::{Duration, SystemTime},
};

use serde::{Deserialize, Deserializer};
use serde_json::Value;

use super::yes;

/// A number from JSON that may arrive as a number, a numeric string or null.
fn num(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.trim().parse().ok(),
        _ => None,
    }
}

fn lenient<'de, D: Deserializer<'de>>(d: D) -> Result<Option<f64>, D::Error> {
    Ok(Option::<Value>::deserialize(d)?.as_ref().and_then(num))
}

/// A list of model ids; anything but an array (absent, null, a lone string) is empty, and an item
/// that is not a non-empty string is skipped.
fn lenient_list<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<String>, D::Error> {
    Ok(match Option::<Value>::deserialize(d)? {
        Some(Value::Array(items)) => items
            .into_iter()
            .filter_map(|v| match v {
                Value::String(s) if !s.trim().is_empty() => Some(s),
                _ => None,
            })
            .collect(),
        _ => Vec::new(),
    })
}

/// `totals`: an object, or nothing (a ledger from before it carried costs, or a damaged field).
fn lenient_totals<'de, D: Deserializer<'de>>(d: D) -> Result<Totals, D::Error> {
    let v = Option::<Value>::deserialize(d)?.unwrap_or(Value::Null);
    Ok(Totals {
        cost_usd_today: v.get("cost_usd_today").and_then(num),
        cost_usd: v.get("cost_usd").and_then(num),
    })
}

/// A string from JSON that may arrive as a string or a number (a reset time as epoch seconds).
fn lenient_text<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    Ok(match Option::<Value>::deserialize(d)? {
        Some(Value::String(s)) if !s.is_empty() => Some(s),
        Some(Value::Number(n)) => Some(n.to_string()),
        _ => None,
    })
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Gateway {
    #[serde(default)]
    pub status: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Quota {
    #[serde(default, deserialize_with = "lenient")]
    pub used: Option<f64>,
    #[serde(default, deserialize_with = "lenient")]
    pub limit: Option<f64>,
    #[serde(default, deserialize_with = "lenient")]
    pub remaining: Option<f64>,
    #[serde(default)]
    pub unit: Option<String>,
    #[serde(default, deserialize_with = "lenient_text")]
    pub resets_at: Option<String>,
}

/// One provider's row in `harvest.json`.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Row {
    pub id: String,
    #[serde(default)]
    pub tier: String,
    #[serde(default = "yes")]
    pub enabled: bool,
    /// `connected`, `needs-key`, `needs-sign-in`, `exhausted`, `error`, `off`, `direct-ok`, `direct-down`.
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub connection: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub requests: Option<f64>,
    #[serde(default, deserialize_with = "lenient")]
    pub success_pct: Option<f64>,
    #[serde(default, deserialize_with = "lenient")]
    pub avg_ms: Option<f64>,
    #[serde(default)]
    pub quota: Option<Quota>,
    #[serde(default)]
    pub note: Option<String>,
    /// Model ids that no longer exist or are no longer free.
    #[serde(default, deserialize_with = "lenient_list")]
    pub dead: Vec<String>,
    /// What this provider cost today, an estimate.
    #[serde(default, deserialize_with = "lenient")]
    pub cost_usd_today: Option<f64>,
}

/// The ledger's totals; every figure is an estimate and may be absent.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Totals {
    pub cost_usd_today: Option<f64>,
    /// Over the log's range.
    pub cost_usd: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Combo {
    #[serde(default)]
    pub members: Vec<String>,
    #[serde(default)]
    pub ready: bool,
}

/// `~/.claude/state/harvest.json`.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Harvest {
    #[serde(default)]
    pub updated: Option<String>,
    #[serde(default)]
    pub gateway: Gateway,
    #[serde(default)]
    pub pool_ready: bool,
    #[serde(default)]
    pub providers: Vec<Row>,
    #[serde(default)]
    pub combos: BTreeMap<String, Combo>,
    #[serde(default, deserialize_with = "lenient_totals")]
    pub totals: Totals,
}

/// Where the ledger lives.
#[must_use]
pub fn harvest_path() -> PathBuf {
    crate::engine::claude_dir().join("state/harvest.json")
}

/// The ledger and how old the file is; `None` when it is missing or not the ledger's JSON.
#[must_use]
pub fn load_harvest(path: &Path) -> Option<(Harvest, Option<Duration>)> {
    let text = fs::read_to_string(path).ok()?;
    let harvest = serde_json::from_str::<Harvest>(&text).ok()?;
    let age = fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| SystemTime::now().duration_since(t).ok());
    Some((harvest, age))
}
