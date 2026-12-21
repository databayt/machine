//! sales — "New today": the records that reached the three CRM workspaces in the last few days, counted by kun
//! (`GET /api/machine/sales/new?days=1..14`). The rows carry a name the CRM already shows to the sales team, never a phone or email;
//! `reachable` only says one exists. A route kun does not have yet is one plain sentence.

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::{
    parse::{count, list, opt_text, parse_json, text_of},
    remote::run,
    types::SalesError,
};
use crate::network::api::{Api, ApiError};

pub(super) const MAX_DAYS: u32 = 14;
const MAX_BRANDS: usize = 8;
const MAX_ROWS: usize = 50;
const MAX_GROUPS: usize = 40;
const SHORT: usize = 64;
const NAME: usize = 200;

/// Records created on one day (`YYYY-MM-DD`).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct NewDay {
    pub day: String,
    pub n: u32,
}

/// Records that came from one source (`facebook`, `unknown`, ...).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct NewSource {
    pub source: String,
    pub n: u32,
}

/// One new record.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct NewRow {
    pub id: String,
    pub name: String,
    pub stage: String,
    pub source: String,
    pub city: Option<String>,
    pub created_at: String,
    /// It has a phone or an email.
    pub reachable: bool,
}

/// One brand's workspace.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct NewBrand {
    /// `hogwarts`, `mkan` or `databayt`.
    pub brand: String,
    pub total: u32,
    /// Oldest day first.
    pub by_day: Vec<NewDay>,
    /// Most records first.
    pub by_source: Vec<NewSource>,
    pub reachable: u32,
    /// Newest first, at most 50.
    pub rows: Vec<NewRow>,
    /// There were more than the rows shown.
    pub capped: bool,
    /// Why this workspace could not be read; the others still answer.
    pub error: Option<String>,
}

/// The answer: `days` days back from `as_of`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct NewToday {
    pub as_of: String,
    pub days: u32,
    pub brands: Vec<NewBrand>,
}

fn clipped(v: &Value, key: &str, max: usize) -> String {
    text_of(v, key).chars().filter(|c| !c.is_control()).take(max).collect()
}

fn row_of(r: &Value) -> Option<NewRow> {
    let id = clipped(r, "id", SHORT);
    (!id.is_empty()).then(|| NewRow {
        id,
        name: clipped(r, "name", NAME),
        stage: clipped(r, "stage", SHORT),
        source: clipped(r, "source", SHORT),
        city: opt_text(r, "city").map(|c| c.chars().filter(|c| !c.is_control()).take(NAME).collect()),
        created_at: clipped(r, "createdAt", SHORT),
        reachable: r.get("reachable").and_then(Value::as_bool).unwrap_or(false),
    })
}

fn brand_of(b: &Value) -> Option<NewBrand> {
    let brand = clipped(b, "brand", SHORT);
    if brand.is_empty() {
        return None;
    }
    let mut by_day: Vec<NewDay> = list(b, "byDay").iter().map(|d| NewDay { day: clipped(d, "day", SHORT), n: count(d, "n") }).filter(|d| !d.day.is_empty()).take(MAX_GROUPS).collect();
    by_day.sort_by(|a, b| a.day.cmp(&b.day));
    let mut by_source: Vec<NewSource> = list(b, "bySource").iter().map(|s| NewSource { source: clipped(s, "source", SHORT), n: count(s, "n") }).filter(|s| !s.source.is_empty()).take(MAX_GROUPS).collect();
    by_source.sort_by(|a, b| b.n.cmp(&a.n).then_with(|| a.source.cmp(&b.source)));
    let mut rows: Vec<NewRow> = list(b, "rows").iter().filter_map(row_of).take(MAX_ROWS).collect();
    rows.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Some(NewBrand {
        brand,
        total: count(b, "total"),
        by_day,
        by_source,
        reachable: count(b, "reachable"),
        rows,
        capped: b.get("capped").and_then(Value::as_bool).unwrap_or(false),
        error: opt_text(b, "error").map(|e| e.chars().filter(|c| !c.is_control()).take(200).collect()),
    })
}

/// kun's answer rebuilt; `None` when it is not an object.
#[must_use]
pub(super) fn parse_new(text: &str) -> Option<NewToday> {
    let v = parse_json(text)?;
    Some(NewToday { as_of: clipped(&v, "asOf", SHORT), days: count(&v, "days"), brands: list(&v, "brands").iter().filter_map(brand_of).take(MAX_BRANDS).collect() })
}

/// The records of the last `days` days (1 to 14).
///
/// # Errors
/// For a number of days outside 1 to 14, when kun does not have the route yet, cannot be reached or answers something else.
pub(super) async fn new_today(api: &impl Api, days: u32) -> Result<NewToday, SalesError> {
    if !(1..=MAX_DAYS).contains(&days) {
        return Err(SalesError::Bad("days must be 1 to 14".to_owned()));
    }
    match api.get(&format!("/api/machine/sales/new?days={days}")).await {
        Ok(text) => parse_new(&text).ok_or_else(|| SalesError::Run("the new-today answer could not be read".to_owned())),
        Err(ApiError::Status { status: 404, .. }) => Err(SalesError::Run(NOT_YET.to_owned())),
        Err(e) => Err(run(&e)),
    }
}

/// What a 404 from one of the routes of this feature says.
pub(super) const NOT_YET: &str = "kun does not have this yet";
