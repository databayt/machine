//! sales — "Going out": what each outreach lane sent today and what its clock would send next. Hogwarts prints it
//! (`scripts/funnel/out-today.ts --json`), the Mac's `sales-sync` pushes it with the sales state and kun holds it as `out`.
//! Every computer reads the same pushed copy, the owner's Mac too. Ids only, never a name, address, phone or email. A kun
//! that has no `out` yet answers `None`, and so does a state whose `out` is broken: the tab is simply empty.

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::{
    parse::{count, list, opt_text, parse_json, text_of},
    remote::run,
    types::SalesError,
    validation::valid_company_id,
};
use crate::network::api::{Api, ApiError};

const MAX_LANES: usize = 40;
const MAX_SENT: usize = 500;
const MAX_NEXT: usize = 20;
const SHORT: usize = 64;
const LONG: usize = 400;

/// What a lane's clock said last: `do` is `send`, `wait`, `digest` or whatever the clock wrote.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct OutStatus {
    pub r#do: String,
    pub why: String,
    pub needs_person: bool,
    pub at: String,
}

/// One message sent today.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct OutSent {
    pub company_id: String,
    pub variant: String,
    /// `opener` or `followup`.
    pub kind: String,
    pub at: String,
    /// `sent`, `failed` or `bounced`.
    pub status: String,
}

/// One message the clock would send next.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct OutNext {
    pub company_id: String,
    pub variant: String,
    /// `opener` or `followup`.
    pub kind: String,
}

/// One lane on one channel today.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct OutLane {
    pub brand: String,
    pub lane: String,
    /// `email` or `whatsapp`.
    pub channel: String,
    /// Whether the lane is switched on; `None` when unknown.
    pub on: Option<bool>,
    pub cap: u32,
    pub sent_today: u32,
    pub status: Option<OutStatus>,
    pub sent: Vec<OutSent>,
    /// In the order the clock sends them, at most 20.
    pub next: Vec<OutNext>,
    /// Checked schools with no first email yet.
    pub ready: u32,
}

/// What goes out today, as hogwarts counted it at `as_of`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct OutToday {
    pub as_of: String,
    pub tz: String,
    /// `YYYY-MM-DD` in `tz`.
    pub day: String,
    pub lanes: Vec<OutLane>,
}

/// A short plain word: the lane, brand, channel and variant ids.
fn word(v: &Value, key: &str) -> Option<String> {
    let s = text_of(v, key);
    (!s.is_empty() && s.chars().count() <= SHORT && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '@' | ':'))).then_some(s)
}

fn clipped(v: &Value, key: &str, max: usize) -> String {
    text_of(v, key).chars().filter(|c| !c.is_control()).take(max).collect()
}

fn status_of(v: &Value) -> Option<OutStatus> {
    let s = v.get("status").filter(|s| s.is_object())?;
    Some(OutStatus {
        r#do: clipped(s, "do", SHORT),
        why: clipped(s, "why", LONG),
        needs_person: s.get("needsPerson").and_then(Value::as_bool).unwrap_or(false),
        at: clipped(s, "at", SHORT),
    })
}

fn lane_of(l: &Value) -> Option<OutLane> {
    let (brand, lane, channel) = (word(l, "brand")?, word(l, "lane")?, word(l, "channel")?);
    let sent = list(l, "sent")
        .iter()
        .filter_map(|s| {
            let company_id = text_of(s, "companyId");
            valid_company_id(&company_id).then(|| OutSent { company_id, variant: clipped(s, "variant", SHORT), kind: clipped(s, "kind", SHORT), at: clipped(s, "at", SHORT), status: clipped(s, "status", SHORT) })
        })
        .take(MAX_SENT)
        .collect();
    let next = list(l, "next")
        .iter()
        .filter_map(|n| {
            let company_id = text_of(n, "companyId");
            valid_company_id(&company_id).then(|| OutNext { company_id, variant: clipped(n, "variant", SHORT), kind: clipped(n, "kind", SHORT) })
        })
        .take(MAX_NEXT)
        .collect();
    Some(OutLane { brand, lane, channel, on: l.get("on").and_then(Value::as_bool), cap: count(l, "cap"), sent_today: count(l, "sentToday"), status: status_of(l), sent, next, ready: count(l, "ready") })
}

/// The `out` document, rebuilt field by field: a lane without a brand, lane and channel is dropped, so is a sent or next row
/// without a company id. `None` when `v` is not an object.
#[must_use]
pub(super) fn parse_out(v: &Value) -> Option<OutToday> {
    v.is_object().then(|| OutToday {
        as_of: clipped(v, "asOf", SHORT),
        tz: opt_text(v, "tz").unwrap_or_default().chars().take(SHORT).collect(),
        day: clipped(v, "day", SHORT),
        lanes: list(v, "lanes").iter().filter_map(lane_of).take(MAX_LANES).collect(),
    })
}

/// `out` out of the sales state kun answers with; `None` when it has none.
#[must_use]
pub(super) fn out_of_state(text: &str) -> Option<OutToday> {
    parse_out(parse_json(text)?.get("out")?)
}

/// Today's `out`, read from kun's pushed state (the owner's Mac and a teammate's computer alike).
///
/// # Errors
/// When kun cannot be reached or refuses. A kun without the state route answers `None`.
pub(super) async fn out(api: &impl Api) -> Result<Option<OutToday>, SalesError> {
    match api.get("/api/machine/sales/state").await {
        Ok(text) => Ok(out_of_state(&text)),
        Err(ApiError::Status { status: 404, .. }) => Ok(None),
        Err(e) => Err(run(&e)),
    }
}
