//! The trial, as the screen draws it: the gate's four checks, the weeks newest first, and the closed cases nobody has marked.
//! Moved from the page (`pure.ts`); `trial.fixture.json` holds what the page answered for each case.

use serde::Serialize;
use ts_rs::TS;

use super::types::{Case, Gate, Scorecard};

/// The thresholds the loop applies (`loop.mjs scorecard`), as the page showed them.
const CLOSED_SHARE: f64 = 0.7;
const QUALITY_SHARE: f64 = 0.9;
const PRIVACY_INCIDENTS: f64 = 0.0;
const MEDIAN_FIRST_REPLY_MIN: f64 = 15.0;

const MS_PER_DAY: i64 = 86_400_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub enum GateKey {
    ClosedShare,
    QualityShare,
    PrivacyIncidents,
    MedianFirstReplyMin,
}

/// One threshold against what was measured.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
pub struct GateCheck {
    pub key: GateKey,
    /// The measured value; null before there is any data.
    pub value: Option<f64>,
    /// What it must reach (at least, exactly or under, by key).
    pub limit: f64,
    /// Null: not measurable yet (neither pass nor fail).
    pub pass: Option<bool>,
}

/// The four thresholds against the gate's numbers (the same limits the loop applies).
#[must_use]
pub fn gate_checks(g: &Gate) -> Vec<GateCheck> {
    let check = |key, value: Option<f64>, limit, ok: fn(f64, f64) -> bool| GateCheck { key, value, limit, pass: value.map(|v| ok(v, limit)) };
    vec![
        check(GateKey::ClosedShare, g.closed_share, CLOSED_SHARE, |v, l| v >= l),
        check(GateKey::QualityShare, g.quality_share, QUALITY_SHARE, |v, l| v >= l),
        check(GateKey::PrivacyIncidents, Some(f64::from(g.privacy_incidents)), PRIVACY_INCIDENTS, |v, l| (v - l).abs() < f64::EPSILON),
        check(GateKey::MedianFirstReplyMin, g.median_first_reply_min, MEDIAN_FIRST_REPLY_MIN, |v, l| v < l),
    ]
}

/// The order `localeCompare` gives ids and dates (letters, digits and `. _ -`): `_ - .` before digits before letters, letters
/// without regard to case at first, then a lower-case letter before the same upper-case one.
fn id_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    let primary = |c: char| match c {
        '_' => 0,
        '-' => 1,
        '.' => 2,
        d if d.is_ascii_digit() => 10 + u32::from(d) - u32::from('0'),
        l => 100 + u32::from(l.to_ascii_lowercase()),
    };
    a.chars()
        .map(primary)
        .cmp(b.chars().map(primary))
        .then_with(|| b.chars().cmp(a.chars()))
}

/// Newest week first (the weeks are `YYYY-MM-DD` Mondays).
pub(super) fn newest_first(card: &mut Scorecard) {
    card.weeks.sort_by(|a, b| id_cmp(&b.week, &a.week));
}

/// A time as milliseconds since the epoch, as the page read it: `YYYY-MM-DD`, or that with `T` (or a space), a clock with
/// optional fraction, and `Z` or `±HH:MM` (a missing zone reads as UTC). Anything else is no time.
#[must_use]
pub(super) fn time_ms(iso: &str) -> Option<i64> {
    let iso = iso.trim();
    let (date, rest) = iso.split_once(['T', ' ']).map_or((iso, None), |(d, r)| (d, Some(r)));
    let mut parts = date.split('-');
    let (year, month, day): (i64, i64, i64) = (parts.next()?.parse().ok()?, parts.next()?.parse().ok()?, parts.next()?.parse().ok()?);
    if parts.next().is_some() || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let days = civil_days(year, month, day);
    let Some(rest) = rest else { return Some(days * MS_PER_DAY) };
    let (clock, zone) = rest.find(['Z', 'z', '+', '-']).map_or((rest, ""), |i| rest.split_at(i));
    let mut hms = clock.split(':');
    let (hour, minute): (i64, i64) = (hms.next()?.parse().ok()?, hms.next()?.parse().ok()?);
    let secs = hms.next().unwrap_or("0");
    let (whole, frac) = secs.split_once('.').unwrap_or((secs, ""));
    let second: i64 = whole.parse().ok()?;
    let millis: i64 = if frac.is_empty() { 0 } else { format!("{:0<3}", &frac[..frac.len().min(3)]).parse().ok()? };
    if hms.next().is_some() || !(0..24).contains(&hour) || !(0..60).contains(&minute) || !(0..60).contains(&second) {
        return None;
    }
    let offset = match zone {
        "" | "Z" | "z" => 0,
        z => {
            let sign = if z.starts_with('-') { -1 } else { 1 };
            let digits: String = z[1..].chars().filter(char::is_ascii_digit).collect();
            if digits.len() != 4 {
                return None;
            }
            sign * (digits[..2].parse::<i64>().ok()? * 3600 + digits[2..].parse::<i64>().ok()? * 60)
        }
    };
    Some(days * MS_PER_DAY + (hour * 3600 + minute * 60 + second - offset) * 1000 + millis)
}

fn civil_days(year: i64, month: i64, day: i64) -> i64 {
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let yoe = year - era * 400;
    let doy = (153 * (if month > 2 { month - 3 } else { month + 9 }) + 2) / 5 + day - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}

/// A case somebody closed (or the loop finished).
fn is_closed(c: &Case) -> bool {
    c.closed_by.is_some() || c.stage == "done"
}

/// Closed cases nobody has marked yet, newest update first (ties by id).
#[must_use]
pub fn to_mark(cases: &[Case]) -> Vec<Case> {
    let when = |c: &Case| c.updated_at.as_deref().and_then(time_ms).unwrap_or(0);
    let mut out: Vec<Case> = cases.iter().filter(|c| is_closed(c) && c.quality.is_none()).cloned().collect();
    out.sort_by(|a, b| when(b).cmp(&when(a)).then_with(|| id_cmp(&a.id, &b.id)));
    out
}

#[cfg(test)]
#[path = "trial_test.rs"]
mod tests;
