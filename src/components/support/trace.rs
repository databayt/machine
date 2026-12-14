//! support/trace — what the loop did to a case, station by station, read straight from `~/.cache/support/<school>/trace/<caseId>.jsonl`
//! (one JSON line per station, no message text), plus the week's count by outcome. Only reads; every word shown is checked first.

use std::{collections::BTreeMap, fs, path::Path};

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::{SupportError, parse::parse_json, send_parse::plain, valid_id};

/// The stations of the loop, in the order a case passes them.
pub(super) const STATIONS: [&str; 7] = ["read", "understand", "check", "answer", "send", "followup", "keep"];

/// The biggest trace file the app reads, in bytes.
const MAX_BYTES: u64 = 256 * 1024;

/// The most lines one case shows.
const MAX_LINES: usize = 200;

/// One station a case passed.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub(super) struct TraceLine {
    pub at: String,
    pub station: String,
    pub outcome: String,
    pub ms: Option<u32>,
    pub model: Option<String>,
    pub tokens: Option<u32>,
    pub reason: Option<String>,
}

/// The week's answers, counted by outcome (most common first).
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub(super) struct Rollup {
    pub days: u32,
    pub outcomes: Vec<OutcomeCount>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
pub(super) struct OutcomeCount {
    pub outcome: String,
    pub n: u32,
}

/// A one-word value: lowercase letters, digits, `-` `_` `.`, up to 32 characters.
fn word(v: &Value, key: &str) -> Option<String> {
    let s = v.get(key)?.as_str()?;
    ((1..=32).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'-' | b'_' | b'.'))).then(|| s.to_owned())
}

fn count(v: &Value, key: &str) -> Option<u32> {
    v.get(key)?.as_u64().and_then(|n| u32::try_from(n).ok())
}

/// One line of the file; `None` for anything that is not a station of the loop (a damaged line, an unknown station).
#[must_use]
pub(super) fn parse_line(line: &str) -> Option<TraceLine> {
    let v = parse_json(line.trim())?;
    let station = word(&v, "station").filter(|s| STATIONS.contains(&s.as_str()))?;
    Some(TraceLine {
        at: plain(v.get("at")?.as_str()?, 40)?,
        station,
        outcome: word(&v, "outcome").unwrap_or_else(|| "other".to_owned()),
        ms: count(&v, "ms"),
        model: v.get("model").and_then(Value::as_str).and_then(|m| plain(m, 40)),
        tokens: count(&v, "tokens"),
        reason: word(&v, "reason"),
    })
}

/// The lines of a trace file in the order they were written; damaged lines are skipped, the newest [`MAX_LINES`] kept.
#[must_use]
pub(super) fn parse_trace(text: &str) -> Vec<TraceLine> {
    let mut lines: Vec<TraceLine> = text.lines().filter_map(parse_line).collect();
    if lines.len() > MAX_LINES {
        lines.drain(..lines.len() - MAX_LINES);
    }
    lines
}

/// `<home>/.cache/support/<school>/trace/<caseId>.jsonl` read safely: plain names, resolved inside the support cache, a regular
/// file, not too big. A missing file is an empty trace.
///
/// # Errors
/// `bad-input` words (as text) for a school or case id that is not a plain name or a path that leaves the cache.
pub(super) fn trace_in(school: &str, case_id: &str, home: &Path) -> Result<Vec<TraceLine>, SupportError> {
    if !valid_id(school) || !valid_id(case_id) {
        return Err(SupportError::Bad("bad-input".to_owned()));
    }
    let file = home.join(".cache/support").join(school).join("trace").join(format!("{case_id}.jsonl"));
    let Ok(real) = file.canonicalize() else { return Ok(Vec::new()) };
    let Ok(root) = home.join(".cache/support").canonicalize() else { return Ok(Vec::new()) };
    if !real.starts_with(&root) {
        return Err(SupportError::Bad("bad-input".to_owned()));
    }
    match fs::metadata(&real) {
        Ok(m) if m.is_file() && m.len() <= MAX_BYTES => Ok(fs::read_to_string(real).map(|t| parse_trace(&t)).unwrap_or_default()),
        _ => Ok(Vec::new()),
    }
}

/// The week's answers by outcome, over every school's traces: a line counts when its station is `answer` and it is newer than
/// `since` (epoch seconds). Only reads files; one that cannot be read counts for nothing.
#[must_use]
pub(super) fn rollup_in(home: &Path, since: u64, days: u32) -> Rollup {
    let mut by: BTreeMap<String, u32> = BTreeMap::new();
    let root = home.join(".cache/support");
    for school in fs::read_dir(&root).into_iter().flatten().flatten() {
        let Some(name) = school.file_name().to_str().map(str::to_owned).filter(|n| valid_id(n)) else { continue };
        for f in fs::read_dir(root.join(&name).join("trace")).into_iter().flatten().flatten() {
            let path = f.path();
            let ok = path.extension().is_some_and(|e| e == "jsonl") && f.metadata().is_ok_and(|m| m.is_file() && m.len() <= MAX_BYTES);
            let Some(text) = ok.then(|| fs::read_to_string(&path).ok()).flatten() else { continue };
            for l in parse_trace(&text).into_iter().filter(|l| l.station == "answer" && super::reader::epoch_of(&l.at).is_some_and(|t| t >= since)) {
                *by.entry(l.outcome).or_default() += 1;
            }
        }
    }
    let mut outcomes: Vec<OutcomeCount> = by.into_iter().map(|(outcome, n)| OutcomeCount { outcome, n }).collect();
    outcomes.sort_by(|a, b| b.n.cmp(&a.n).then_with(|| a.outcome.cmp(&b.outcome)));
    Rollup { days, outcomes }
}
