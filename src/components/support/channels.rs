//! support/channels — what each door of the support line received lately, read-only and masked.
//!
//! Sources: the loop's `health.json` (is the door working), `cases.json` (which door a case came through; a row with no door is a
//! `WhatsApp` read) and each case's private raw file `~/.cache/support/<school>/cases/<id>.json`, of which only `scrubbedText`,
//! `chat` and `createdAt` are read: never `text`, `sender` or the messages. The scrubbed text is masked once more here (numbers,
//! emails) and cut short. The inbox (chatbot, report) is read by kun's loop, not by the app: the doors show what the loop
//! brought in, and `ok` is unknown (`off` / `not-wired`) while the inbox is switched off or has no source here (the help door).

use std::{fs, path::Path, sync::LazyLock};

use regex::Regex;
use serde_json::Value;

use super::{
    help_types::{Channel, ChannelRow},
    parse::{parse_cases, parse_json},
    reader::{epoch_of, read_health},
    types::Case,
    validation::valid_id,
};

pub(super) const DOORS: [&str; 4] = ["whatsapp", "chatbot", "report", "help"];
const LATEST: usize = 10;
const TEXT_MAX: usize = 140;
const MAX_RAW_BYTES: u64 = 512 * 1024;

static PHONE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\+?\d[\d\s().\-]{5,}\d").expect("phone pattern"));
static EMAIL: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[\w.+\-]+@[\w\-]+\.[\w.\-]+").expect("email pattern"));

/// Text safe to show: numbers and emails replaced, whitespace folded, cut to `max` characters.
#[must_use]
pub(super) fn masked(text: &str, max: usize) -> String {
    let t = EMAIL.replace_all(text, "[EMAIL]");
    let t = PHONE.replace_all(&t, "[PHONE]");
    let folded = t.split_whitespace().collect::<Vec<_>>().join(" ");
    if folded.chars().count() <= max {
        return folded;
    }
    let mut cut: String = folded.chars().take(max).collect();
    cut.push('…');
    cut
}

/// The door of a case; a row with none or an unknown one is a `WhatsApp` read.
pub(super) fn door_of(c: &Case) -> &str {
    c.door.as_deref().filter(|d| DOORS.contains(d)).unwrap_or("whatsapp")
}

/// The private raw file of a case, parsed (none when the ids are odd, the file is missing, too big or broken).
pub(super) fn raw_in(home: &Path, c: &Case) -> Option<Value> {
    if !valid_id(&c.id) || !valid_id(&c.school) {
        return None;
    }
    let p = home.join(".cache/support").join(&c.school).join("cases").join(format!("{}.json", c.id));
    fs::metadata(&p).ok().filter(|m| m.is_file() && m.len() <= MAX_RAW_BYTES)?;
    parse_json(&fs::read_to_string(p).ok()?)
}

/// The masked, scrubbed text of a raw case; empty when the loop wrote none (the unscrubbed `text` is never used).
pub(super) fn scrubbed(raw: &Value, max: usize) -> String {
    raw.get("scrubbedText").and_then(Value::as_str).map(|t| masked(t, max)).unwrap_or_default()
}

/// When the case arrived: the raw file's `createdAt`, else the case's `openedAt`.
pub(super) fn arrived(raw: Option<&Value>, c: &Case) -> Option<String> {
    raw.and_then(|r| r.get("createdAt")).and_then(Value::as_str).map(str::to_owned).or_else(|| c.opened_at.clone())
}

fn label_of(raw: Option<&Value>, c: &Case) -> String {
    let chat = raw.and_then(|r| r.get("chat")).and_then(Value::as_str).map(|s| masked(s, 24)).filter(|s| !s.is_empty());
    chat.or_else(|| c.sender_role.as_deref().map(|s| masked(s, 24)).filter(|s| !s.is_empty())).unwrap_or_else(|| door_of(c).to_owned())
}

/// What a door's health says: `ok` and why not. `whatsapp` reads `health.whatsapp`; `chatbot` and `report` read the inbox (a
/// switched-off inbox is unknown, not failing); `help` has no source on this computer.
fn health_of(door: &str, health: &super::reader::Health, inbox_off: bool) -> (Option<bool>, Option<String>, Option<String>) {
    match door {
        "whatsapp" => health.whatsapp.as_ref().map_or((None, Some("unknown".to_owned()), None), |w| (Some(w.ok), w.reason.clone(), w.last_message_at.clone())),
        "chatbot" | "report" => match &health.inbox {
            None => (None, Some("not-wired".to_owned()), None),
            Some(_) if inbox_off => (None, Some("off".to_owned()), None),
            Some(i) => (Some(i.ok), i.reason.clone(), None),
        },
        _ => (None, Some("not-wired".to_owned()), None),
    }
}

/// The four doors at `now` (seconds since the epoch).
#[must_use]
pub fn channels_in(home: &Path, now: u64) -> Vec<Channel> {
    let claude = home.join(".claude");
    let health = read_health(&claude);
    // `parse_health` drops the reason of a read that worked, and an inbox that is switched off "worked": ask the file itself.
    let inbox_off = fs::read_to_string(claude.join("state/support/health.json"))
        .ok()
        .and_then(|t| parse_json(&t))
        .is_some_and(|h| h.get("inbox").and_then(|i| i.get("reason")).and_then(Value::as_str) == Some("off"));
    let cases = fs::read_to_string(claude.join("state/support/cases.json")).map(|t| parse_cases(&t).cases).unwrap_or_default();
    DOORS
        .iter()
        .map(|door| {
            let mut rows: Vec<(u64, ChannelRow)> = cases
                .iter()
                .filter(|c| door_of(c) == *door)
                .map(|c| {
                    let raw = raw_in(home, c);
                    let at = arrived(raw.as_ref(), c);
                    let secs = at.as_deref().and_then(epoch_of).unwrap_or(0);
                    (secs, ChannelRow { at, chat: label_of(raw.as_ref(), c), text: raw.as_ref().map(|r| scrubbed(r, TEXT_MAX)).unwrap_or_default(), case_id: Some(c.id.clone()) })
                })
                .collect();
            rows.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.case_id.cmp(&a.1.case_id)));
            let count_24h = u32::try_from(rows.iter().filter(|(s, _)| *s > 0 && now.saturating_sub(*s) <= 86_400).count()).unwrap_or(u32::MAX);
            let (ok, reason, health_last) = health_of(door, &health, inbox_off);
            let last_at = rows.first().and_then(|(_, r)| r.at.clone()).or(health_last);
            Channel { door: (*door).to_owned(), ok, reason, last_at, count_24h, latest: rows.into_iter().take(LATEST).map(|(_, r)| r).collect() }
        })
        .collect()
}
