//! The ChatGPT-seat side of the turn log: one row per session of `voice-metrics.jsonl` (moved out of `turnlog.rs`).

use std::path::Path;

use serde_json::Value;

use super::{SEAT_FILE, lines_of};

/// One ChatGPT-seat session, from a row of `voice-metrics.jsonl`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SeatSession {
    /// The session went live.
    pub ok: bool,
    pub engine: Option<String>,
    /// Press to briefed, in ms.
    pub briefed_ms: Option<u32>,
    /// Press to live, in ms.
    pub live_ms: Option<u32>,
    /// Why a failed session failed.
    pub reason: Option<String>,
    /// Unix seconds.
    pub at: u64,
}

fn seat_from(v: &Value) -> Option<SeatSession> {
    if v.get("probe").and_then(Value::as_bool).unwrap_or(false) {
        return None;
    }
    let ms = |k: &str| v.get(k).and_then(Value::as_u64).map(|n| u32::try_from(n).unwrap_or(u32::MAX));
    let text = |k: &str| v.get(k).and_then(Value::as_str).map(str::to_owned);
    let at = v.get("at").and_then(|a| a.as_u64().or_else(|| a.as_str()?.parse().ok())).unwrap_or(0);
    Some(SeatSession {
        ok: v.get("ok").and_then(Value::as_bool).unwrap_or(false),
        engine: text("engine"),
        briefed_ms: ms("briefed_ms"),
        live_ms: ms("live_ms"),
        reason: text("reason"),
        at,
    })
}

/// The seat sessions written at or after `since_unix`, probes and broken lines left out.
#[must_use]
pub fn read_seat_in(dir: &Path, since_unix: u64) -> Vec<SeatSession> {
    lines_of(dir, SEAT_FILE)
        .iter()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter_map(|v| seat_from(&v))
        .filter(|s| s.at >= since_unix)
        .collect()
}
