use std::{fs, path::Path};

use serde_json::Value;

use super::{
    reader::{FIRST_READ_GRACE_SECS, INBOX_REASONS, STALE_AFTER_SECS, WA_REASONS},
    reader_types::{Gates, Groups, Health, InboxHealth, Notice, ReadStatus, WhatsappHealth},
};

fn text(v: &Value, key: &str) -> Option<String> {
    match v.get(key) {
        Some(Value::String(s)) if !s.is_empty() => Some(s.clone()),
        _ => None,
    }
}

/// The reason of a failed read: one of `known`, else `error`. A read that worked has none.
fn reason_of(v: &Value, ok: bool, known: &[&str]) -> Option<String> {
    if ok {
        return None;
    }
    Some(text(v, "reason").filter(|r| known.contains(&r.as_str())).unwrap_or_else(|| "error".to_owned()))
}

/// `health.json`, leniently: a missing, broken or wrong-typed file is unknown (`Health::default()`), a part whose `ok` is not a
/// boolean is unknown too.
#[must_use]
pub fn parse_health(text_in: &str) -> Health {
    let Some(root) = serde_json::from_str::<Value>(text_in).ok().filter(Value::is_object) else { return Health::default() };
    let whatsapp = root.get("whatsapp").filter(|w| w.is_object()).and_then(|w| {
        let ok = w.get("ok").and_then(Value::as_bool)?;
        Some(WhatsappHealth { ok, reason: reason_of(w, ok, &WA_REASONS), at: text(w, "at"), last_message_at: text(w, "lastMessageAt") })
    });
    let inbox = root.get("inbox").filter(|i| i.is_object()).and_then(|i| {
        let ok = i.get("ok").and_then(Value::as_bool)?;
        Some(InboxHealth { ok, reason: reason_of(i, ok, &INBOX_REASONS), detail: text(i, "detail").unwrap_or_default(), at: text(i, "at") })
    });
    Health { whatsapp, inbox }
}

/// `<claude>/state/support/health.json`; a missing file is unknown.
#[must_use]
pub fn read_health(claude: &Path) -> Health {
    fs::read_to_string(claude.join("state/support/health.json")).map(|t| parse_health(&t)).unwrap_or_default()
}

/// The word for `health` at `now` (seconds since the epoch).
///
/// Off when the setting is off; unknown when the loop wrote nothing usable. A read that failed is `no-access` or `error`. One
/// that worked is `stale` once its `at` is over 20 minutes old (judged by `at`: a tick can succeed with no new messages), except
/// in the first 10 minutes after the setting was turned on, when an older read only means the first one is still to come. An
/// inbox that failed (`http` or `error`) is an error once `WhatsApp` is fine; an inbox that is `off` never is.
#[must_use]
pub fn status_of(health: &Health, gates: &Gates, now: u64) -> ReadStatus {
    if !gates.enabled {
        return ReadStatus::Off;
    }
    let Some(w) = &health.whatsapp else { return ReadStatus::Unknown };
    let at = w.at.as_deref().and_then(epoch_of);
    let waiting_for_first = gates.since > 0 && now.saturating_sub(gates.since) <= FIRST_READ_GRACE_SECS && at.is_none_or(|a| a < gates.since);
    if !w.ok {
        if waiting_for_first {
            return ReadStatus::Unknown;
        }
        return if w.reason.as_deref() == Some("no-access") { ReadStatus::NoAccess } else { ReadStatus::Error };
    }
    let Some(at) = at else { return ReadStatus::Unknown };
    if now.saturating_sub(at) > STALE_AFTER_SECS {
        return if waiting_for_first { ReadStatus::Unknown } else { ReadStatus::Stale };
    }
    match &health.inbox {
        Some(i) if !i.ok && matches!(i.reason.as_deref(), Some("http" | "error")) => ReadStatus::Error,
        _ => ReadStatus::Ok,
    }
}

#[must_use]
pub fn groups_of(health: &Health, gates: &Gates, now: u64) -> Groups {
    let status = status_of(health, gates, now);
    Groups {
        enabled: gates.enabled,
        available: gates.available,
        notice: Notice::of(status, gates.enabled, gates.available),
        status,
        last_read_at: health.whatsapp.as_ref().filter(|w| w.ok).and_then(|w| w.at.clone()),
    }
}

/// `YYYY-MM-DDTHH:MM:SS[.fff](Z|±HH:MM)` as seconds since the epoch; `None` for anything else (a missing zone reads as UTC).
#[must_use]
pub fn epoch_of(iso: &str) -> Option<u64> {
    let (date, rest) = iso.trim().split_once(['T', ' '])?;
    let mut ymd = date.split('-');
    let year: i64 = ymd.next()?.parse().ok()?;
    let month: i64 = ymd.next()?.parse().ok()?;
    let day: i64 = ymd.next()?.parse().ok()?;
    if ymd.next().is_some() || !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    let (clock, zone) = rest.find(['Z', 'z', '+', '-']).map_or((rest, ""), |i| rest.split_at(i));
    let mut hms = clock.split(':');
    let hour: i64 = hms.next()?.parse().ok()?;
    let minute: i64 = hms.next()?.parse().ok()?;
    let second: i64 = hms.next().map_or(Some(0), |s| s.split('.').next()?.parse().ok())?;
    if hms.next().is_some() || !(0..24).contains(&hour) || !(0..60).contains(&minute) || !(0..61).contains(&second) {
        return None;
    }
    let offset: i64 = match zone {
        "" | "Z" | "z" => 0,
        zone => {
            let sign = if zone.starts_with('-') { -1 } else { 1 };
            let digits: String = zone[1..].chars().filter(char::is_ascii_digit).collect();
            if digits.len() != 4 {
                return None;
            }
            let (zone_h, zone_m): (i64, i64) = (digits[..2].parse().ok()?, digits[2..].parse().ok()?);
            sign * (zone_h * 3600 + zone_m * 60)
        }
    };
    // Days since 1970-01-01 (Howard Hinnant's days-from-civil).
    let year = if month <= 2 { year - 1 } else { year };
    let era = year.div_euclid(400);
    let year_of_era = year - era * 400;
    let day_of_year = (153 * (if month > 2 { month - 3 } else { month + 9 }) + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    let days = era * 146_097 + day_of_era - 719_468;
    u64::try_from(days * 86_400 + hour * 3600 + minute * 60 + second - offset).ok()
}

/// Seconds since the epoch, now.
#[must_use]
pub fn now_secs() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())
}
