use std::collections::BTreeMap;

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use ts_rs::TS;

/// A map of facets whose values may arrive as strings, numbers or booleans.
fn lenient_map<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, String>, D::Error> {
    let raw = Option::<BTreeMap<String, Value>>::deserialize(d)?.unwrap_or_default();
    Ok(raw
        .into_iter()
        .filter_map(|(k, v)| {
            let v = match v {
                Value::String(s) => s,
                Value::Number(n) => n.to_string(),
                Value::Bool(b) => b.to_string(),
                _ => return None,
            };
            Some((k, v))
        })
        .collect())
}

/// One of the options on the home, already ordered by the script.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct BoardOption {
    /// `waiting`, `next` or `start`.
    pub role: String,
    /// The formula id, e.g. `video.production.plan`.
    pub id: String,
    pub label_en: String,
    pub label_ar: String,
    /// A lucide icon name; the UI falls back to a bulb.
    pub icon: Option<String>,
    /// The route id the formula runs in.
    pub route: Option<String>,
    /// `issue` or `none`: whether accepting the plan records an issue.
    pub record: String,
    pub score: f64,
    pub why: Vec<String>,
    /// `formula` (the tap fills the formula) or `quick` (the tap writes `prompt` and refines it); an older kun sends none, which is a formula.
    #[serde(deserialize_with = "known_kind")]
    pub kind: String,
    /// A quick action's ready prompt; none for a formula.
    pub prompt: Option<String>,
    /// The slot values to hand back to `fill`.
    #[serde(deserialize_with = "lenient_map")]
    pub set: BTreeMap<String, String>,
    /// `private` or `own` when the formula says where its data lives; anything else is none.
    #[serde(deserialize_with = "known_data")]
    pub data: Option<String>,
}

/// What the person is focused on: the sub-department, the block and the open issue. It re-ranks the board and
/// is handed to `match` and `fill`; every field is optional and an empty or invalid one is left out of the call,
/// so an older kun (which knows none of the flags) still works.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default, rename_all = "camelCase")]
pub struct StationFocus {
    pub sub: Option<String>,
    pub block: Option<String>,
    /// `databayt/<repo>#<n>`.
    pub issue: Option<String>,
    pub issue_title: Option<String>,
    /// The issue's labels, comma separated.
    pub issue_labels: Option<String>,
}

/// The sprint's goal and tasks as the station prints them on the board.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
pub struct BoardSprint {
    pub number: u32,
    pub title: String,
    /// First and last day, `YYYY-MM-DD`.
    pub start: String,
    pub end: String,
    pub goal: Words,
    pub tasks: Vec<SprintTask>,
}

/// One task of the sprint file, with the issue it became once it has one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
pub struct SprintTask {
    pub id: String,
    pub title: String,
    pub formula: Option<String>,
    /// `databayt/<repo>#<n>`, once the task has an issue.
    pub issue: Option<String>,
    pub owner: Option<String>,
    pub points: Option<u32>,
    pub due: Option<String>,
    pub state: Option<String>,
    /// Whether the title must stay out of a prompt. A kun that sends no flag (older) reads as private.
    #[serde(default = "private_by_default")]
    pub private: bool,
}

/// The fail-safe: no flag means private.
pub(super) const fn private_by_default() -> bool {
    true
}

/// The departure board: zero to three options. `error` says why it is empty when it failed.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
pub struct Board {
    pub department: String,
    pub repo: Option<String>,
    pub options: Vec<BoardOption>,
    pub error: Option<String>,
    /// The department's current sprint; none when the station sends none (an older kun) or it is malformed.
    pub sprint: Option<BoardSprint>,
    /// `--all` only: the scoring weights the script sent. Not in the TS `Board`; `BoardAll` adds it.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(skip)]
    pub weights: Option<Value>,
    /// `--all` only: every candidate the script ranked (the client scores them). Not in the TS `Board`.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(skip)]
    pub candidates: Option<Value>,
}

/// A local reference the formula wants on the CDN: where it is, where it goes and its link.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct FillUpload {
    pub local: String,
    pub key: String,
    pub url: String,
}

/// One formula, filled. Unfilled slots stay in `prompt` as the script writes them.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Filled {
    pub id: String,
    pub prompt: String,
    pub route: Option<String>,
    pub record: String,
    pub missing: Vec<String>,
    /// The formula the request asked for when the script moved it to another.
    pub redirected_from: Option<String>,
    pub uploads: Vec<FillUpload>,
    /// The model the formula asks for (`opus`, `sonnet` or `haiku`; never anything else, never Fable).
    pub model: Option<String>,
    /// The effort the formula asks for (`low` .. `max`).
    pub effort: Option<String>,
    /// `private` or `own` when the formula says where its data lives; anything else is none.
    #[serde(deserialize_with = "known_data")]
    pub data: Option<String>,
}

/// A string in both languages.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Words {
    pub en: String,
    pub ar: String,
}

/// One choice of a question.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct QuestionOption {
    #[serde(deserialize_with = "lenient_string")]
    pub value: String,
    pub label: Words,
    /// Slots this choice sets on the others (a combined "cut"); the UI ignores it, `fill` applies it.
    #[serde(deserialize_with = "lenient_opt_map", skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub sets: Option<BTreeMap<String, String>>,
}

/// One slot the formula still wants answered: asked with no model, answered from a list or typed.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Question {
    pub slot: String,
    /// `choice`, `ask` or `market`.
    pub kind: String,
    pub q: Words,
    pub options: Vec<QuestionOption>,
    #[serde(deserialize_with = "lenient_opt_string")]
    pub default: Option<String>,
    #[serde(deserialize_with = "lenient_opt_string")]
    pub current: Option<String>,
}

/// The questions of one formula, in the formula's order; empty when nothing is left to ask.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Questions {
    pub id: String,
    pub questions: Vec<Question>,
    /// The line said before the questions, placeholders already filled; none when the formula has no intro.
    pub intro: Option<Words>,
}

fn scalar(v: Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s),
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    }
}

fn lenient_string<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(Option::<Value>::deserialize(d)?.and_then(scalar).unwrap_or_default())
}

fn lenient_opt_map<'de, D: Deserializer<'de>>(d: D) -> Result<Option<BTreeMap<String, String>>, D::Error> {
    let raw = Option::<Value>::deserialize(d)?;
    Ok(match raw {
        Some(Value::Object(_)) => Some(lenient_map(raw.unwrap_or(Value::Null)).map_err(serde::de::Error::custom)?),
        _ => None,
    })
}

fn lenient_opt_string<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    Ok(Option::<Value>::deserialize(d)?.and_then(scalar))
}

/// A formula's data class: only `private` and `own` are kept, so nothing else reaches the UI.
fn known_data<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    Ok(Option::<Value>::deserialize(d)?
        .and_then(scalar)
        .filter(|s| matches!(s.as_str(), "private" | "own")))
}

/// A formula option's kind: `quick` or (anything else, including none) `formula`.
fn known_kind<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(match Option::<Value>::deserialize(d)?.and_then(scalar).as_deref() {
        Some("quick") => "quick".to_owned(),
        _ => "formula".to_owned(),
    })
}

/// One formula the sentence reader ranked for the typed draft.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct ReadItem {
    pub id: String,
    /// 0..1, best first.
    pub score: f64,
}

/// The reader's list: a missing key, a null or a non-array is empty; a row without a string id and a number
/// score is skipped, so one bad row never fails the whole match.
fn lenient_read<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<ReadItem>, D::Error> {
    let Some(Value::Array(rows)) = Option::<Value>::deserialize(d)? else { return Ok(Vec::new()) };
    Ok(rows
        .into_iter()
        .filter_map(|row| {
            let id = row.get("id")?.as_str().filter(|s| !s.is_empty())?.to_owned();
            let score = row.get("score")?.as_f64().filter(|n| n.is_finite())?;
            Some(ReadItem { id, score })
        })
        .collect())
}

/// The switch's answer for typed text.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Match {
    /// The formula id, or none.
    pub id: Option<String>,
    pub confidence: f64,
    /// Another department when the text names one.
    pub dept: Option<String>,
    /// Slot values the sentence itself gave ("give the classroom scene to sedon" names the piece
    /// and the person); handed to `fill` with the id.
    #[serde(deserialize_with = "lenient_map")]
    pub set: BTreeMap<String, String>,
    /// The sentence reader's ranked formulas for the draft, best first; empty from a station that sends none.
    /// Only the home's ranker reads it: it never fills anything.
    #[serde(deserialize_with = "lenient_read")]
    pub read: Vec<ReadItem>,
}
