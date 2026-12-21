//! sales — the outreach lanes as the Queue tab shows them: for each lane what it waits for, who sends it, how long since it last
//! moved and what comes next. The lanes are a bundled copy of kun's `departments/sales/lanes.json` (`lanes.fixture.json`; a teammate has no kun
//! checkout). Last progress is read only where the app has a real event for it: today that is the schools lane (a list drawn, a list approved, a
//! message sent today). Every other lane has no record, and a lane with no record is never stalled.

use serde::Serialize;
use ts_rs::TS;

use super::{
    parse::{count, list, opt_text, parse_json, text_of},
    types::Wave,
};

/// The bundled copy of kun's lanes.
pub(super) const LANES: &str = include_str!("lanes.fixture.json");
/// A lane with nothing moving for this many days is stalled.
pub(super) const STALLED_DAYS: u32 = 7;
const DAY: u64 = 86_400;

/// What switches a lane: the outreach loop of a brand's network (`kind` `loop`, with `brand` and `network`), or a team job (`kind` `job`,
/// with `key`). A lane that nothing runs yet has no control.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct LaneControl {
    /// `loop` or `job`.
    pub kind: String,
    pub brand: Option<String>,
    pub network: Option<String>,
    pub key: Option<String>,
}

/// One lane of one brand, ready to draw.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct LaneRow {
    pub brand: String,
    pub id: String,
    /// `active`, `waiting-for-list`, `waiting-for-person` or `parked`.
    pub state: String,
    /// The address its messages go out from.
    pub sender: String,
    /// `ready` or `none`: whether the lane has a list.
    pub list_state: String,
    /// What comes next: `send`, `list`, `approve` or `none`.
    pub next: String,
    /// Messages a day the lane may send (0 when it does not send yet).
    pub daily_cap: u32,
    /// Whole days since the last progress; `None` when the app has no record.
    pub idle_days: Option<u32>,
    /// What the last progress was: `drawn`, `approved` or `sent-today`.
    pub progress: Option<String>,
    /// No progress for [`STALLED_DAYS`] days or more, and the lane is not parked.
    pub stalled: bool,
    /// What switches the lane on and off; `None` when nothing runs it yet.
    pub control: Option<LaneControl>,
}

/// The `control` of a lane in the file: a known kind with its words, else none.
fn control_of(l: &serde_json::Value) -> Option<LaneControl> {
    let c = l.get("control").filter(|c| c.is_object())?;
    let kind = text_of(c, "kind");
    let word = |k: &str| opt_text(c, k).filter(|w| w.len() <= 64 && w.chars().all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.' | ':')));
    let control = LaneControl { kind, brand: word("brand"), network: word("network"), key: word("key") };
    match control.kind.as_str() {
        "loop" if control.brand.is_some() && control.network.is_some() => Some(control),
        "job" if control.key.is_some() => Some(control),
        _ => None,
    }
}

/// `YYYY-MM-DD[T..]` as seconds since the epoch (the zone is ignored: the rule counts whole days); `None` for anything else or before 2000.
#[must_use]
#[allow(clippy::many_single_char_names)] // y m d: the civil-date formula reads best in its own letters
pub(super) fn epoch_of(iso: &str) -> Option<u64> {
    let n = |r: std::ops::Range<usize>| iso.get(r).and_then(|s| s.parse::<i64>().ok());
    let (y, m, d) = (n(0..4)?, n(5..7)?, n(8..10)?);
    if !(2000..=9999).contains(&y) || !(1..=12).contains(&m) || !(1..=31).contains(&d) || iso.get(4..5) != Some("-") || iso.get(7..8) != Some("-") {
        return None;
    }
    let (h, mi, s) = if iso.get(10..11) == Some("T") { (n(11..13).unwrap_or(0), n(14..16).unwrap_or(0), n(17..19).unwrap_or(0)) } else { (0, 0, 0) };
    // Days from civil (Howard Hinnant).
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let days = era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468;
    u64::try_from(days * 86_400 + h * 3600 + mi * 60 + s).ok()
}

/// The newest real event of the schools lane: `(seconds, what)`. A message sent today counts as now.
fn schools_progress(waves: &[Wave], sent_today: Option<u32>, now: u64) -> Option<(u64, &'static str)> {
    let mut best: Option<(u64, &'static str)> = (sent_today.unwrap_or(0) > 0).then_some((now, "sent-today"));
    let mut take = |at: Option<u64>, what: &'static str| {
        if let Some(t) = at.filter(|t| best.is_none_or(|(b, _)| *t > b)) {
            best = Some((t, what));
        }
    };
    for w in waves {
        take(w.approved.as_ref().and_then(|a| epoch_of(&a.at)), "approved");
        take(w.created_at.as_deref().and_then(epoch_of), "drawn");
    }
    best
}

/// What comes next for a lane in `state`.
fn next_of(state: &str) -> &'static str {
    match state {
        "active" => "send",
        "waiting-for-list" => "list",
        "waiting-for-person" => "approve",
        _ => "none",
    }
}

/// Every lane in the file, in its order. `sent_today` is the line's count (`None` when it could not be read); `now` is seconds since the epoch.
#[must_use]
pub(super) fn lane_rows(doc: &str, waves: &[Wave], sent_today: Option<u32>, now: u64) -> Vec<LaneRow> {
    let Some(v) = parse_json(doc) else { return Vec::new() };
    list(&v, "lanes")
        .iter()
        .filter_map(|l| {
            let (brand, id) = (text_of(l, "brand"), text_of(l, "id"));
            if brand.is_empty() || id.is_empty() {
                return None;
            }
            let state = text_of(l, "state");
            let event = (brand == "hogwarts" && id == "schools").then(|| schools_progress(waves, sent_today, now)).flatten();
            let idle_days = event.map(|(t, _)| u32::try_from(now.saturating_sub(t) / DAY).unwrap_or(u32::MAX));
            Some(LaneRow {
                brand,
                id,
                next: next_of(&state).to_owned(),
                stalled: state != "parked" && idle_days.is_some_and(|d| d >= STALLED_DAYS),
                state,
                sender: text_of(l, "sender"),
                list_state: l.get("list").map(|x| text_of(x, "state")).unwrap_or_default(),
                daily_cap: count(l, "dailyCap"),
                idle_days,
                progress: event.map(|(_, what)| what.to_owned()),
                control: control_of(l),
            })
        })
        .collect()
}
