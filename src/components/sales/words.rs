//! sales — the words we send, as kun compiles them: every funnel stage's parts per brand (`/api/machine/sales/funnel`) and the
//! openers per brand and lane (`/api/machine/sales/openers`). Read-only; a person suggests new words through `suggest.rs`.

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::{
    new_today::NOT_YET,
    parse::{bad, count, list, opt_text, parse_json, text_of},
    remote::{api_message, run},
    suggest::{MAX_BODY, valid_brand},
    types::SalesError,
};
use crate::network::api::{Api, ApiError};

const MAX_BRANDS: usize = 8;
const MAX_STAGES: usize = 40;
const MAX_PARTS: usize = 200;
const MAX_OPENERS: usize = 500;
const SHORT: usize = 80;

/// The same words in Arabic and English.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Bilingual {
    pub ar: String,
    pub en: String,
}

/// One piece of text of a funnel stage: its `path` is what a suggestion points at.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct FunnelPart {
    /// `<stage>.<ar|en>`, `<stage>.silence.<i>.<ar|en>` or `<stage>.branch.<i>.<ar|en>`.
    pub path: String,
    pub label: Bilingual,
    /// `ar` or `en`.
    pub lang: String,
    pub text: String,
}

/// One stage of a brand's funnel.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct FunnelStage {
    pub id: String,
    pub goal: Bilingual,
    /// Who sends it: a person or the loop.
    pub owner: String,
    pub parts: Vec<FunnelPart>,
}

/// A brand's funnel, newest version.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct FunnelBrand {
    pub brand: String,
    pub version: u32,
    pub stages: Vec<FunnelStage>,
}

/// One opener (a first message).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Opener {
    pub brand: String,
    pub lane: String,
    pub id: String,
    pub lang: String,
    pub channel: String,
    pub angle: Option<String>,
    /// Whether it is in use; `None` when the lane does not say.
    pub active: Option<bool>,
    pub text: String,
}

fn clipped(v: &Value, key: &str, max: usize) -> String {
    text_of(v, key).chars().filter(|c| !c.is_control()).take(max).collect()
}

fn pair(v: &Value, key: &str) -> Bilingual {
    let o = v.get(key).unwrap_or(&Value::Null);
    Bilingual { ar: clipped(o, "ar", 400), en: clipped(o, "en", 400) }
}

fn part_of(p: &Value) -> Option<FunnelPart> {
    let path = clipped(p, "path", 120);
    (!path.is_empty()).then(|| FunnelPart { path, label: pair(p, "label"), lang: clipped(p, "lang", 8), text: text_of(p, "text").chars().take(MAX_BODY).collect() })
}

fn stage_of(s: &Value) -> Option<FunnelStage> {
    let id = clipped(s, "id", SHORT);
    (!id.is_empty()).then(|| FunnelStage { id, goal: pair(s, "goal"), owner: clipped(s, "owner", SHORT), parts: list(s, "parts").iter().filter_map(part_of).take(MAX_PARTS).collect() })
}

/// The funnel answer: brands in the order kun gave, an unknown brand dropped.
#[must_use]
pub(super) fn parse_funnel(text: &str) -> Vec<FunnelBrand> {
    let Some(v) = parse_json(text) else { return Vec::new() };
    list(&v, "brands")
        .iter()
        .filter_map(|b| {
            let brand = text_of(b, "brand");
            valid_brand(&brand).then(|| FunnelBrand { brand, version: count(b, "version"), stages: list(b, "stages").iter().filter_map(stage_of).take(MAX_STAGES).collect() })
        })
        .take(MAX_BRANDS)
        .collect()
}

/// The openers answer: active ones first, then in the order kun gave.
#[must_use]
pub(super) fn parse_openers(text: &str) -> Vec<Opener> {
    let Some(v) = parse_json(text) else { return Vec::new() };
    let mut all: Vec<Opener> = list(&v, "items")
        .iter()
        .filter_map(|o| {
            let (brand, id) = (text_of(o, "brand"), clipped(o, "id", SHORT));
            (valid_brand(&brand) && !id.is_empty()).then(|| Opener {
                brand,
                lane: clipped(o, "lane", SHORT),
                id,
                lang: clipped(o, "lang", 8),
                channel: clipped(o, "channel", 24),
                angle: opt_text(o, "angle").map(|a| a.chars().filter(|c| !c.is_control()).take(SHORT).collect()),
                active: o.get("active").and_then(Value::as_bool),
                text: text_of(o, "text").chars().take(MAX_BODY).collect(),
            })
        })
        .take(MAX_OPENERS)
        .collect();
    all.sort_by_key(|o| std::cmp::Reverse(o.active == Some(true)));
    all
}

fn failed(e: &ApiError) -> SalesError {
    match e {
        ApiError::Status { status: 404, .. } => SalesError::Run(NOT_YET.to_owned()),
        ApiError::Status { .. } => SalesError::Run(api_message(e)),
        e => run(e),
    }
}

/// Every brand's funnel text.
///
/// # Errors
/// When kun does not have the route yet, cannot be reached or refuses.
pub(super) async fn funnel(api: &impl Api) -> Result<Vec<FunnelBrand>, SalesError> {
    api.get("/api/machine/sales/funnel").await.map(|t| parse_funnel(&t)).map_err(|e| failed(&e))
}

/// The openers of one brand, or of all.
///
/// # Errors
/// For a brand that is not one of ours, or when kun does not have the route yet, cannot be reached or refuses.
pub(super) async fn openers(api: &impl Api, brand: Option<&str>) -> Result<Vec<Opener>, SalesError> {
    let path = match brand.map(str::trim).filter(|b| !b.is_empty()) {
        None => "/api/machine/sales/openers".to_owned(),
        Some(b) if valid_brand(b) => format!("/api/machine/sales/openers?brand={b}"),
        Some(_) => return Err(bad("not a brand")),
    };
    api.get(&path).await.map(|t| parse_openers(&t)).map_err(|e| failed(&e))
}
