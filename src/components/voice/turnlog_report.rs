//! The report over `voice-turns.jsonl` and `voice-metrics.jsonl`: per mode, p50 / p90 of each measure against its
//! budget (a measure passes when its p90 is within the budget), and the ChatGPT-seat summary that
//! `scripts/voice-metrics.mjs` prints. Pure: rows in, numbers out.

use std::{collections::BTreeMap, fmt::Write as _};

use serde::Serialize;

use super::{SeatSession, TurnMode, TurnRow};

#[path = "turnlog_counts.rs"]
mod counts_impl;
pub use counts_impl::Counts;

/// One measure: how many turns carried both its ends, p50 and p90, and the budget it is held to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Measure {
    pub name: &'static str,
    /// `ms`, or `x100` for a ratio in hundredths (850 is 8.50 times real time).
    pub unit: &'static str,
    pub n: usize,
    pub p50: Option<u32>,
    pub p90: Option<u32>,
    /// The largest value, kept only for the measures where a single bad turn is the point (`decode`, `listener behind`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max: Option<u32>,
    pub budget: Option<u32>,
    /// `p90 <= budget`; `None` without a budget or without data.
    pub pass: Option<bool>,
}

/// All measures of one mode.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ModeReport {
    pub mode: TurnMode,
    pub count: usize,
    /// Turns cut at the limit or flushed: counted, but left out of the end-of-turn measure.
    pub forced: usize,
    pub measures: Vec<Measure>,
}

/// What the seat sessions came to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SeatSummary {
    pub sessions: usize,
    pub ok: usize,
    /// Whole percent of sessions that went live.
    pub success_pct: Option<u32>,
    /// Median press to briefed over the sessions that went live.
    pub briefed_median_ms: Option<u32>,
    /// Median press to live over the sessions that went live.
    pub live_median_ms: Option<u32>,
}

/// The whole report.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Report {
    pub modes: Vec<ModeReport>,
    /// Turns that failed, counted by the code of why (`offline`, `cap`, ...); empty when none did.
    pub failed: BTreeMap<String, usize>,
    pub seat: SeatSummary,
    /// What the Converse rows say about the brain: where the brief came from, notes states, cache reads, early answers.
    pub counts: Counts,
}

struct Spec {
    name: &'static str,
    unit: &'static str,
    budget: Option<u32>,
    of: fn(&TurnRow) -> Option<u32>,
    /// Report the maximum too.
    max: bool,
}

const fn ms(name: &'static str, budget: Option<u32>, of: fn(&TurnRow) -> Option<u32>) -> Spec {
    Spec { name, unit: "ms", budget, of, max: false }
}

/// A measure with no budget whose maximum is shown beside p50 and p90.
const fn ms_max(name: &'static str, of: fn(&TurnRow) -> Option<u32>) -> Spec {
    Spec { name, unit: "ms", budget: None, of, max: true }
}

/// `a - b`, when both ends exist and the order is sane.
fn span(a: Option<u32>, b: Option<u32>) -> Option<u32> {
    a.zip(b).and_then(|(a, b)| a.checked_sub(b))
}

fn times_real(r: &TurnRow) -> Option<u32> {
    let (audio, took) = (u64::from(r.audio_ms?), u64::from(r.ms.transcript?));
    (took > 0).then(|| u32::try_from(audio * 100 / took).unwrap_or(u32::MAX))
}

/// The first token's wait minus the server's own `total`, for rows that carry the server's timing; never below 0.
fn road_and_app(r: &TurnRow) -> Option<u32> {
    let wait = r.ms.first_token?.saturating_sub(r.ms.transcript?);
    Some(wait.saturating_sub(r.kun.as_ref()?.total?))
}

const CONVERSE: &[Spec] = &[
    ms("end of turn", Some(500), |r| if r.forced { None } else { r.ms.endpoint }),
    // Words ready before the end of turn (the early final) wait 0 ms after it.
    ms("transcript", Some(300), |r| r.ms.transcript.zip(r.ms.endpoint).map(|(t, e)| t.saturating_sub(e))),
    // The final decode, and how far the listener was behind the live audio when it began (0 for words the early decode had).
    ms_max("decode", |r| r.ms.decode),
    // What kept it: on a quiet Mac a check takes about 110 ms and a decode 200; four times that is a busy graphics chip.
    ms_max("early decode", |r| r.ms.early_decode),
    ms_max("language check", |r| r.ms.check),
    ms_max("listener behind", |r| r.lag),
    ms("first token", None, |r| span(r.ms.first_token, r.ms.transcript)),
    ms("kun: sign-in", None, |r| r.kun.as_ref()?.auth),
    ms("kun: brief", None, |r| r.kun.as_ref()?.brief),
    ms("kun: knowledge search", None, |r| r.kun.as_ref()?.notes),
    ms("kun: budget check", None, |r| r.kun.as_ref()?.ledger),
    ms("kun: model's first word", None, |r| r.kun.as_ref()?.model),
    ms("kun: whole server", None, |r| r.kun.as_ref()?.total),
    // What the server did not spend: the road to kun and back, plus this app's own work.
    ms("road and app", None, road_and_app),
    ms("first sentence", Some(500), |r| span(r.ms.first_sentence, r.ms.transcript)),
    ms("audio ready", None, |r| span(r.ms.audio_ready, r.ms.first_sentence)),
    ms("first audio", Some(200), |r| span(r.ms.first_audio, r.ms.first_sentence)),
    ms("speech end to first audio", Some(1_000), |r| r.ms.first_audio),
    ms("interrupt to silence", Some(200), |r| span(r.ms.interrupt_stop, r.ms.interrupt)),
];

const DICTATION: &[Spec] = &[
    ms("mic opens", None, |r| r.ms.mic),
    ms("first draft", None, |r| r.ms.first_draft),
    ms("recorder stops", None, |r| r.ms.stopped),
    ms("speech model", None, |r| r.ms.decode),
    ms("transcript", None, |r| r.ms.transcript),
    ms("cleanup", None, |r| span(r.ms.cleaned, r.ms.transcript)),
    Spec { name: "times real time", unit: "x100", budget: None, of: times_real, max: false },
];

const REPLY: &[Spec] = &[
    ms("first token", None, |r| r.ms.first_token),
    ms("first sentence", None, |r| r.ms.first_sentence),
    ms("handed to the voice", None, |r| r.ms.audio_ready),
    ms("audio end", None, |r| r.ms.audio_end),
];

/// The nearest-rank percentile `p` (0-100) of an ascending list, or `None` when it is empty.
#[must_use]
pub fn percentile(sorted: &[u32], p: u8) -> Option<u32> {
    let rank = (usize::from(p.min(100)) * sorted.len()).div_ceil(100).max(1);
    sorted.get(rank - 1).copied()
}

fn median(mut v: Vec<u32>) -> Option<u32> {
    v.sort_unstable();
    let m = v.len() / 2;
    if v.len() % 2 == 1 {
        v.get(m).copied()
    } else {
        let (a, b) = (u64::from(*v.get(m.checked_sub(1)?)?), u64::from(*v.get(m)?));
        u32::try_from((a + b).div_ceil(2)).ok()
    }
}

fn mode_report(mode: TurnMode, rows: &[TurnRow], specs: &[Spec]) -> ModeReport {
    let mine: Vec<&TurnRow> = rows.iter().filter(|r| r.mode == mode).collect();
    let measures = specs
        .iter()
        .map(|s| {
            let mut v: Vec<u32> = mine.iter().filter_map(|r| (s.of)(r)).collect();
            v.sort_unstable();
            let p90 = percentile(&v, 90);
            Measure {
                name: s.name,
                unit: s.unit,
                n: v.len(),
                p50: percentile(&v, 50),
                p90,
                max: v.last().copied().filter(|_| s.max),
                budget: s.budget,
                pass: s.budget.zip(p90).map(|(b, p)| p <= b),
            }
        })
        .collect();
    ModeReport { mode, count: mine.len(), forced: mine.iter().filter(|r| r.forced).count(), measures }
}

fn seat_summary(seat: &[SeatSession]) -> SeatSummary {
    let ok: Vec<&SeatSession> = seat.iter().filter(|s| s.ok).collect();
    let pct = (ok.len() * 100 + seat.len() / 2).checked_div(seat.len()).and_then(|p| u32::try_from(p).ok());
    SeatSummary {
        sessions: seat.len(),
        ok: ok.len(),
        success_pct: pct,
        briefed_median_ms: median(ok.iter().filter_map(|s| s.briefed_ms).collect()),
        live_median_ms: median(ok.iter().filter_map(|s| s.live_ms).collect()),
    }
}

/// The report: one block per mode (converse, dictation, reply), then the seat sessions.
#[must_use]
pub fn report(rows: &[TurnRow], seat: &[SeatSession]) -> Report {
    Report {
        modes: vec![
            mode_report(TurnMode::Converse, rows, CONVERSE),
            mode_report(TurnMode::Dictation, rows, DICTATION),
            mode_report(TurnMode::Reply, rows, REPLY),
        ],
        failed: failed_by_code(rows),
        seat: seat_summary(seat),
        counts: Counts::of(rows),
    }
}

fn failed_by_code(rows: &[TurnRow]) -> BTreeMap<String, usize> {
    let mut by = BTreeMap::new();
    for why in rows.iter().filter_map(|r| r.why.as_deref()) {
        *by.entry(why.to_owned()).or_insert(0) += 1;
    }
    by
}

fn show(v: Option<u32>, unit: &str) -> String {
    match (v, unit) {
        (None, _) => "-".to_owned(),
        (Some(x), "x100") => format!("{}.{:02}x", x / 100, x % 100),
        (Some(x), _) => format!("{x} ms"),
    }
}

fn secs(v: Option<u32>) -> String {
    v.map_or_else(|| "-".to_owned(), |x| {
        let tenths = (x + 50) / 100;
        format!("{}.{} s", tenths / 10, tenths % 10)
    })
}

/// The report as text: a line per measure with n, p50, p90, the budget and `pass` or `over`.
#[must_use]
pub fn render(r: &Report) -> String {
    let mut out = String::new();
    for m in &r.modes {
        let _ = writeln!(out, "{:?}: {} turns ({} forced)", m.mode, m.count, m.forced);
        for x in &m.measures {
            let mark = match x.pass {
                Some(true) => "pass",
                Some(false) => "over",
                None => "",
            };
            let budget = x.budget.map_or_else(String::new, |b| format!("  budget {}", show(Some(b), x.unit)));
            let budget = x.max.map_or(budget, |m| format!("  max {}", show(Some(m), x.unit)));
            let _ = writeln!(
                out,
                "  {:<26} n={:<4} p50 {:<10} p90 {:<10}{budget} {mark}",
                x.name,
                x.n,
                show(x.p50, x.unit),
                show(x.p90, x.unit)
            );
        }
        if m.mode == TurnMode::Converse {
            out.push_str(&r.counts.line());
        }
    }
    if !r.failed.is_empty() {
        let by: Vec<String> = r.failed.iter().map(|(why, n)| format!("{why} {n}")).collect();
        let _ = writeln!(out, "failed turns: {} ({})", r.failed.values().sum::<usize>(), by.join(", "));
    }
    let s = &r.seat;
    let rate = s.success_pct.map_or_else(|| "-".to_owned(), |p| format!("{p}%"));
    let _ = writeln!(
        out,
        "seat: {} sessions, {} ok ({rate}), briefed {}, live {} (medians)",
        s.sessions,
        s.ok,
        secs(s.briefed_median_ms),
        secs(s.live_median_ms)
    );
    out
}
