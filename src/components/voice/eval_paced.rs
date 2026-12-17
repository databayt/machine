//! `--voice-eval --stream --paced`: the clips are fed at the speed a microphone delivers them, so a decode that is slower
//! than the speech makes the listener fall behind, which a replay as fast as it will go can never show. A [`Probe`] wraps
//! the transcriber twice: below the conversation's tap it times every real decode (early, final, language check); above it
//! it reads each final job's `behind` and works out the transcript wait. Only numbers are kept, never words.
//!
//! The transcript wait of a piece runs from the last loud chunk before the audio that closed the piece (the chunk is
//! marked loud by the speech gate, or by its level when the gate is off) to the moment its final job answered, which is the
//! moment the session sends `Final`. Chunks are 100 ms, so it is exact to about that.

use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

use serde::Serialize;

use crate::voice::{
    engine::Tongue,
    session::{Job, Transcriber, vad::Mark},
    turnlog::percentile,
    types::VoiceError,
};

/// Samples per chunk: 100 ms at 16 kHz, what the real microphone hands over.
pub(super) const CHUNK: usize = 1_600;
/// Without a speech gate, a chunk louder than this (RMS) counts as speech.
const LOUD: f32 = 0.02;

static ON: AtomicBool = AtomicBool::new(false);
static DATA: Mutex<Data> = Mutex::new(Data::new());

/// What the run measured so far, in milliseconds.
#[derive(Default)]
pub(super) struct Data {
    early: Vec<u32>,
    fin: Vec<u32>,
    lang: Vec<u32>,
    lag: u32,
    wait: Option<u32>,
    /// The scheduled end of every loud chunk of the open session, in order.
    loud: Vec<Instant>,
}

impl Data {
    const fn new() -> Self {
        Self { early: Vec::new(), fin: Vec::new(), lang: Vec::new(), lag: 0, wait: None, loud: Vec::new() }
    }

    /// The wait of a final job made at `made` (the time it began less its `behind`) and answered at `now`.
    fn waited(&mut self, made: Instant, now: Instant) {
        let from = self.loud.iter().rev().find(|t| **t <= made).copied().unwrap_or(made);
        let ms = ms(now.saturating_duration_since(from));
        self.wait = Some(self.wait.map_or(ms, |w| w.max(ms)));
    }
}

fn ms(d: Duration) -> u32 {
    u32::try_from(d.as_millis()).unwrap_or(u32::MAX)
}

fn data() -> std::sync::MutexGuard<'static, Data> {
    DATA.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// Turns the paced feed on for this run.
pub(super) fn enable() {
    ON.store(true, Ordering::Release);
}

pub(super) fn on() -> bool {
    ON.load(Ordering::Acquire)
}

/// A session starts: its loud chunks are its own.
pub(super) fn begin() {
    data().loud.clear();
}

/// Whether a chunk holds speech: the gate's marks when it made any, else its level.
pub(super) fn is_loud(chunk: &[f32], marks: &[Mark]) -> bool {
    if marks.iter().any(|m| *m != Mark::Unjudged) {
        return marks.contains(&Mark::Speech);
    }
    let sum: f32 = chunk.iter().map(|s| s * s).sum();
    #[allow(clippy::cast_precision_loss)]
    let rms = (sum / chunk.len().max(1) as f32).sqrt();
    rms > LOUD
}

/// Notes a loud chunk that ended at `at`.
pub(super) fn loud(at: Instant) {
    data().loud.push(at);
}

/// Sleeps until `at` (an absolute time, so one late chunk does not push the rest back).
pub(super) fn sleep_until(at: Instant) {
    std::thread::sleep(at.saturating_duration_since(Instant::now()));
}

/// Times what it wraps. `above` is the wrapper outside the tap (lag and wait), else the one below it (decodes).
pub(super) struct Probe {
    inner: Arc<dyn Transcriber>,
    above: bool,
}

impl Probe {
    pub(super) fn wrap(inner: Arc<dyn Transcriber>, above: bool) -> Arc<dyn Transcriber> {
        Arc::new(Self { inner, above })
    }
}

impl Transcriber for Probe {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        let began = Instant::now();
        let res = self.inner.transcribe(job);
        let (now, took) = (Instant::now(), ms(began.elapsed()));
        if job.draft {
            return res;
        }
        let mut d = data();
        if self.above {
            d.lag = d.lag.max(ms(job.behind));
            if job.early.is_none() {
                d.waited(began.checked_sub(job.behind).unwrap_or(began), now);
            }
        } else if job.early.is_some() {
            d.early.push(took);
        } else {
            d.fin.push(took);
        }
        drop(d);
        res
    }

    fn detect(&self, pcm: &[f32]) -> Option<Tongue> {
        let began = Instant::now();
        let out = self.inner.detect(pcm);
        if !self.above {
            data().lang.push(ms(began.elapsed()));
        }
        out
    }
}

/// How many times, and the median and the largest, of one kind of decode.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub(super) struct Stat {
    pub(super) n: usize,
    pub(super) p50: Option<u32>,
    pub(super) max: Option<u32>,
}

fn stat(v: &[u32]) -> Stat {
    let mut v = v.to_vec();
    v.sort_unstable();
    Stat { n: v.len(), p50: percentile(&v, 50), max: v.last().copied() }
}

/// What a paced run came to.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub(super) struct Summary {
    pub(super) early: Stat,
    #[serde(rename = "final")]
    pub(super) fin: Stat,
    pub(super) language_checks: Stat,
    pub(super) worst_lag_ms: u32,
    pub(super) worst_wait_ms: Option<u32>,
}

fn summarize(d: &Data) -> Summary {
    Summary { early: stat(&d.early), fin: stat(&d.fin), language_checks: stat(&d.lang), worst_lag_ms: d.lag, worst_wait_ms: d.wait }
}

fn line(name: &str, s: &Stat) -> String {
    let ms = |v: Option<u32>| v.map_or_else(|| "-".to_owned(), |x| format!("{x} ms"));
    format!("  {name:<16} {:<4} p50 {:<9} max {}", s.n, ms(s.p50), ms(s.max))
}

fn render(s: &Summary) -> String {
    let wait = s.worst_wait_ms.map_or_else(|| "-".to_owned(), |w| format!("{w} ms"));
    [
        "paced: real time, 1600-sample chunks; decodes by kind (count, p50, max)".to_owned(),
        line("early", &s.early),
        line("final", &s.fin),
        line("language checks", &s.language_checks),
        format!("  worst listener lag      {} ms", s.worst_lag_ms),
        format!("  worst transcript wait   {wait} (last loud chunk before the close, to the Final)"),
    ]
    .join("\n")
}

/// `report` with the paced numbers: a block after the text, or a `paced` key in the JSON. Unchanged when the run was not paced.
pub(super) fn attach(report: String, json: bool) -> String {
    if !on() {
        return report;
    }
    let s = summarize(&data());
    if !json {
        return format!("{report}\n\n{}", render(&s));
    }
    match (serde_json::from_str::<serde_json::Value>(&report), serde_json::to_value(&s)) {
        (Ok(serde_json::Value::Object(mut o)), Ok(p)) => {
            o.insert("paced".to_owned(), p);
            serde_json::to_string_pretty(&o).unwrap_or(report)
        }
        _ => report,
    }
}

#[cfg(test)]
#[path = "eval_paced_test.rs"]
mod tests;
