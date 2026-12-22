//! The numbers of every voice turn, and the report that reads them back. One line of numbers per turn is appended to
//! `~/.kun/machine/voice-turns.jsonl`, beside `voice-metrics.jsonl` (one line per ChatGPT-seat session). Numbers and
//! short ids only: no field may ever hold what was said (`clean` drops any string that is not a short id). The report
//! gives p50 / p90 per stage against a budget; later speech and latency work is judged against it.

use std::{
    fs::{self, OpenOptions},
    io::Write as _,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// No stage lasts longer than ten minutes: a larger value is a bug or a clock jump.
const MAX_MS: u32 = 600_000;
const TURNS_FILE: &str = "voice-turns.jsonl";
const SEAT_FILE: &str = "voice-metrics.jsonl";

/// Which kind of turn a row measures, and so where its clock started.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "voice/types.ts")]
pub enum TurnMode {
    /// A live conversation: the clock starts at the end of the person's speech.
    Converse,
    /// A dictation: the clock starts when the mic is released.
    Dictation,
    /// The reply to a dictated message: the clock starts when the message is sent.
    Reply,
}

/// Milliseconds from the turn's start to each stage, whichever the mode has.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(default)]
#[ts(export, export_to = "voice/types.ts")]
pub struct StageMs {
    /// The pause that ended the person's turn was waited out.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub endpoint: Option<u32>,
    /// The words came back from the speech model.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub transcript: Option<u32>,
    /// The dictated text was cleaned up.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub cleaned: Option<u32>,
    /// The brain's first token.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub first_token: Option<u32>,
    /// The first whole sentence of the reply.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub first_sentence: Option<u32>,
    /// The first sentence was turned into audio.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub audio_ready: Option<u32>,
    /// The page began to play the first audio.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub first_audio: Option<u32>,
    /// The last audio finished.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub audio_end: Option<u32>,
    /// The person spoke over the reply.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub interrupt: Option<u32>,
    /// The reply went quiet after the interruption.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub interrupt_stop: Option<u32>,
    /// Dictation: from asking for the microphone to its first sound. Speech before that is lost.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub mic: Option<u32>,
    /// Dictation: from asking for the microphone to the first grey words.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub first_draft: Option<u32>,
    /// Dictation: from release until the recorder handed over the clip.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub stopped: Option<u32>,
    /// Dictation: what the speech model itself took over the clip.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub decode: Option<u32>,
    /// Conversation: the early decode, and the language check, that ran since the piece before.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub early_decode: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub check: Option<u32>,
}

impl StageMs {
    fn capped(self) -> Self {
        let c = |v: Option<u32>| v.map(|x| x.min(MAX_MS));
        Self {
            endpoint: c(self.endpoint),
            transcript: c(self.transcript),
            cleaned: c(self.cleaned),
            first_token: c(self.first_token),
            first_sentence: c(self.first_sentence),
            audio_ready: c(self.audio_ready),
            first_audio: c(self.first_audio),
            audio_end: c(self.audio_end),
            interrupt: c(self.interrupt),
            interrupt_stop: c(self.interrupt_stop),
            mic: c(self.mic),
            first_draft: c(self.first_draft),
            stopped: c(self.stopped),
            decode: c(self.decode),
            early_decode: c(self.early_decode),
            check: c(self.check),
        }
    }
}

/// One turn's line in `voice-turns.jsonl`. Numbers and short ids only.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub struct TurnRow {
    /// Unix seconds, set by the writer whatever the caller sent.
    #[serde(default)]
    pub at: String,
    pub mode: TurnMode,
    /// `ar`, `en`, ...
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub lang: Option<String>,
    /// The page's language (`ar` / `en`) when the turn began, omitted when unknown: `lang` may differ from it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub page: Option<String>,
    /// The speech model: `base`, `small` or `turbo`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub model: Option<String>,
    /// Which brain answered, e.g. `haiku` or `local`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub source: Option<String>,
    /// The gate id of a push-to-talk send, so the line joins the gate trace in `prompts.jsonl`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub gate: Option<String>,
    /// The piece was cut at the length limit or flushed by stop: there was no pause to measure.
    #[serde(default)]
    pub forced: bool,
    /// Length of the person's clip (dictation), for times real time.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub audio_ms: Option<u32>,
    /// Why a spoken reply failed (`offline`, `cap`, `server`, ...): a short code, never words. Not in `types.ts`: the page never sets it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(skip)]
    pub why: Option<String>,
    /// What kun's server reported about the turn (`timing` event): numbers and fixed codes. Not in `types.ts`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(skip)]
    pub kun: Option<KunTiming>,
    /// The reply came from the early stream: the brain was asked before the pause ended. Written only when true.
    #[serde(default, skip_serializing_if = "is_false")]
    #[ts(skip)]
    pub early: bool,
    /// The app version, stamped by the writer on every row.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(skip)]
    pub v: Option<String>,
    /// Conversation: how far the listener was behind the live audio when the piece's final decode began (ms). Written only
    /// when known; rows from an older app lack it. Not in `types.ts`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(skip)]
    pub lag: Option<u32>,
    /// Conversation: what ended the reply before its end (`voice`, `words`, `more`, `tap`). Not in `types.ts`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(skip)]
    pub cut: Option<String>,
    /// Conversation: how finished the piece sounded to the turn judge, in percent (`turn_judge.rs`). Not in `types.ts`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(skip)]
    pub finished: Option<u8>,
    #[serde(default)]
    pub ms: StageMs,
}

/// A string is kept only when it is 1-64 ASCII letters, digits, `-`, `_` or `.`: text can never ride in.
fn short_id(s: Option<String>) -> Option<String> {
    s.filter(|v| {
        (1..=64).contains(&v.len()) && v.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    })
}

/// The row as it may be written: every number held to ten minutes, every string a short id or gone, `at` cleared (the
/// writer stamps it).
#[must_use]
pub fn clean(row: TurnRow) -> TurnRow {
    TurnRow {
        at: String::new(),
        lang: short_id(row.lang),
        page: short_id(row.page),
        model: short_id(row.model),
        source: short_id(row.source),
        gate: short_id(row.gate),
        why: short_id(row.why),
        cut: short_id(row.cut),
        kun: row.kun.map(KunTiming::cleaned),
        v: None,
        lag: row.lag.map(|x| x.min(MAX_MS)),
        audio_ms: row.audio_ms.map(|x| x.min(MAX_MS)),
        ms: row.ms.capped(),
        ..row
    }
}

fn unix_now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// Appends one row, as given, to `voice-turns.jsonl` in `dir`.
///
/// # Errors
/// When the file cannot be opened or written.
pub fn append_in(dir: &Path, row: &TurnRow) -> std::io::Result<()> {
    let mut line = serde_json::to_string(row)?;
    line.push('\n');
    OpenOptions::new().create(true).append(true).open(dir.join(TURNS_FILE))?.write_all(line.as_bytes())
}

/// Cleans, stamps and appends one row under the machine folder. Errors are swallowed: a full disk must never break a
/// voice turn.
pub fn append(row: TurnRow) {
    let Ok(dir) = crate::pack::machine_dir() else { return };
    let _ = append_in(&dir, &stamped(row));
}

/// The row as it is written: cleaned, then stamped with the time and the app version whatever the caller sent.
fn stamped(row: TurnRow) -> TurnRow {
    TurnRow { at: unix_now().to_string(), v: Some(env!("CARGO_PKG_VERSION").to_owned()), ..clean(row) }
}

/// `voice_turn_log` — the page's one row per dictation or spoken reply. Async, so the append never runs on the UI thread.
#[tauri::command]
pub(super) async fn voice_turn_log(row: TurnRow) {
    append(row);
}

fn lines_of(dir: &Path, name: &str) -> Vec<String> {
    fs::read_to_string(dir.join(name)).unwrap_or_default().lines().map(str::to_owned).collect()
}

/// The rows written at or after `since_unix`; lines that do not parse are skipped.
#[must_use]
pub fn read_in(dir: &Path, since_unix: u64) -> Vec<TurnRow> {
    lines_of(dir, TURNS_FILE)
        .iter()
        .filter_map(|l| serde_json::from_str::<TurnRow>(l).ok())
        .filter(|r| r.at.parse::<u64>().unwrap_or(0) >= since_unix)
        .collect()
}

#[path = "turnlog_kun.rs"]
mod kun_impl;
use kun_impl::is_false;
pub use kun_impl::KunTiming;
#[path = "turnlog_seat.rs"]
mod seat_impl;
pub use seat_impl::{SeatSession, read_seat_in};
#[path = "turnlog_report.rs"]
mod report_impl;
pub use report_impl::{Counts, Measure, ModeReport, Report, SeatSummary, percentile, render, report};

/// The report over the last `window_secs` seconds of both files under the machine folder: rendered text, or its JSON.
#[must_use]
pub fn latency_main(window_secs: u64, json: bool) -> String {
    let Ok(dir) = crate::pack::machine_dir() else { return "no machine folder".to_owned() };
    let since = unix_now().saturating_sub(window_secs);
    let r = report(&read_in(&dir, since), &read_seat_in(&dir, since));
    if json { serde_json::to_string_pretty(&r).unwrap_or_default() } else { render(&r) }
}

#[cfg(test)]
#[path = "turnlog_test.rs"]
mod tests;
