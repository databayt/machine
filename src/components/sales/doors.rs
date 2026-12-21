//! sales — the door ledger: which marketing door brings leads, and which leads still wait for an answer. Kun passes hogwarts'
//! `GET/POST /api/sales/doors` on at `/api/machine/sales/doors` (the sales key stays on kun's side, like the line's). Every answer is
//! rebuilt field by field, ordered here, and a route that is not there yet (404) or a ledger that is not created (`ready:false`)
//! is one plain "not ready" answer, never an error and never a table of zeros.

use serde::Serialize;
use serde_json::{Value, json};
use ts_rs::TS;

use super::{
    parse::{count, list, parse_json, text_of},
    remote::{api_message, run},
    types::SalesError,
};
use crate::network::api::{Api, ApiError};

/// Weeks the report may span (hogwarts refuses more than 26).
pub(super) const MAX_WEEKS: u32 = 26;
pub(super) const DEFAULT_WEEKS: u32 = 8;
/// The most rows one answer keeps.
const MAX_WEEK_ROWS: usize = 2000;
const MAX_OPEN: usize = 200;
const DOOR_MAX: usize = 40;
const ID_MAX: usize = 64;
const BY_MAX: usize = 60;

/// One door in one week.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct DoorWeek {
    pub door: String,
    /// Monday of the week, `YYYY-MM-DD`.
    pub week: String,
    pub clicks: u32,
    pub leads: u32,
    pub answered: u32,
    pub not_answered: u32,
    /// Leads that reached a trial or beyond.
    pub trials: u32,
    pub paid: u32,
}

/// A lead nobody has answered: its id, the door it came through and how long it has waited.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct OpenLead {
    pub id: String,
    pub door: String,
    pub age_minutes: u32,
}

/// The report. `ready` is false while the ledger does not exist yet (or the route is not deployed): then both lists are empty.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct DoorsState {
    pub ready: bool,
    /// Newest week first; inside a week, the door with most unanswered leads first.
    pub weeks: Vec<DoorWeek>,
    /// Oldest first.
    pub open: Vec<OpenLead>,
}

fn is_door(s: &str) -> bool {
    !s.is_empty() && s.len() <= DOOR_MAX && s.split('-').all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

fn is_week(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10 && b.iter().enumerate().all(|(i, c)| if i == 4 || i == 7 { *c == b'-' } else { c.is_ascii_digit() })
}

/// A lead id as the ledger writes it: letters, digits, `_` and `-`, at most 64.
#[must_use]
pub(super) fn valid_lead_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= ID_MAX && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

/// The person who answered: the login if it is a plain one, else `team`.
#[must_use]
pub(super) fn answered_by(login: Option<&str>) -> String {
    login.map(str::trim).filter(|l| !l.is_empty() && l.len() <= BY_MAX && l.chars().all(|c| !c.is_control())).unwrap_or("team").to_owned()
}

/// The stage a person may set when answering; anything else is refused.
#[must_use]
pub(super) fn valid_stage(s: &str) -> bool {
    matches!(s, "none" | "trial" | "paid")
}

/// The report from kun's answer text: rows rebuilt and ordered, bad rows dropped, `ready` false unless the answer says true.
#[must_use]
pub(super) fn parse_doors(text: &str) -> Option<DoorsState> {
    let v = parse_json(text)?;
    if v.get("ready").and_then(Value::as_bool) != Some(true) {
        return Some(DoorsState::default());
    }
    let mut weeks: Vec<DoorWeek> = list(&v, "weeks")
        .iter()
        .filter_map(|w| {
            let (door, week) = (text_of(w, "door"), text_of(w, "week"));
            (is_door(&door) && is_week(&week)).then(|| DoorWeek {
                door,
                week,
                clicks: count(w, "clicks"),
                leads: count(w, "leads"),
                answered: count(w, "answered"),
                not_answered: count(w, "notAnswered"),
                trials: count(w, "trials"),
                paid: count(w, "paid"),
            })
        })
        .collect();
    weeks.sort_by(|a, b| b.week.cmp(&a.week).then(b.not_answered.cmp(&a.not_answered)).then(a.door.cmp(&b.door)));
    weeks.truncate(MAX_WEEK_ROWS);
    let mut open: Vec<OpenLead> = list(&v, "open")
        .iter()
        .filter_map(|o| {
            let (id, door) = (text_of(o, "id"), text_of(o, "door"));
            (valid_lead_id(&id) && is_door(&door)).then(|| OpenLead { id, door, age_minutes: count(o, "ageMinutes") })
        })
        .collect();
    open.sort_by(|a, b| b.age_minutes.cmp(&a.age_minutes).then(a.id.cmp(&b.id)));
    open.truncate(MAX_OPEN);
    Some(DoorsState { ready: true, weeks, open })
}

/// What kun's answer to the report means: a 404 (no route yet) is "not ready", not a failure.
///
/// # Errors
/// On a missing token, a refusal, a network failure or an answer that is not a report.
pub(super) fn doors_of(answer: Result<String, ApiError>) -> Result<DoorsState, SalesError> {
    match answer {
        Ok(text) => parse_doors(&text).ok_or_else(|| SalesError::Run("the door report could not be read".to_owned())),
        Err(ApiError::Status { status: 404, .. }) => Ok(DoorsState::default()),
        Err(e) => Err(run(&e)),
    }
}

/// The report for the last `weeks` weeks (1 to 26; anything else is the default 8).
///
/// # Errors
/// As [`doors_of`].
pub(super) async fn doors(api: &impl Api, weeks: Option<u32>) -> Result<DoorsState, SalesError> {
    let weeks = weeks.filter(|w| (1..=MAX_WEEKS).contains(w)).unwrap_or(DEFAULT_WEEKS);
    doors_of(api.get(&format!("/api/machine/sales/doors?weeks={weeks}")).await)
}

/// Marks one lead answered by `by`; the ledger keeps the first answer time.
///
/// # Errors
/// When the id or stage is not valid, or kun cannot be reached or refuses.
pub(super) async fn answer(api: &impl Api, id: &str, by: &str, stage: Option<&str>) -> Result<(), SalesError> {
    if !valid_lead_id(id) {
        return Err(SalesError::Bad("not a lead id".to_owned()));
    }
    if stage.is_some_and(|s| !valid_stage(s)) {
        return Err(SalesError::Bad("not a stage".to_owned()));
    }
    let mut body = json!({ "id": id, "answeredBy": answered_by(Some(by)) });
    if let Some(s) = stage {
        body["stage"] = json!(s);
    }
    api.post("/api/machine/sales/doors", body.to_string()).await.map(|_| ()).map_err(|e| match e {
        ApiError::Status { status: 404, .. } => SalesError::Run("that lead is not in the list any more".to_owned()),
        ApiError::Status { status: 503, .. } => SalesError::Run("the ledger could not save it, try again".to_owned()),
        e => SalesError::Run(api_message(&e)),
    })
}
