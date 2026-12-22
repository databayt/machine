//! The tap between a conversation and its listener: it remembers the language each final piece was decoded in, and
//! numbers the final jobs so the actor can time each turn from its own piece (`converse_clock.rs`). It also
//! keeps the one early decode (`converse_early.rs`): the listener decodes a piece early in its pause, and when the
//! piece closes with the same audio the tap answers the final job from that result instead of decoding it again.

use std::{
    collections::VecDeque,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU32, Ordering},
    },
    time::{Duration, Instant},
};

use super::{
    super::{
        engine::Tongue,
        namefix,
        session::{Job, Transcriber},
        turn_judge::Judge,
        types::VoiceError,
    },
    hold::{HOLD_FRAMES, HoldLink, trails_off},
};

/// Whole milliseconds, held to what a `u32` can say.
fn ms(d: Duration) -> u32 {
    u32::try_from(d.as_millis()).unwrap_or(u32::MAX)
}

/// What an early decode found.
pub(super) struct Early {
    pub text: String,
    /// The detector's loud-frame count when the piece was taken (`Job::early`).
    pub loud: u64,
    /// The language THIS decode ran in (not the last final piece's).
    pub lang: String,
}

/// The number of a final piece, and the language it was decoded in (`None` for a decode that failed).
pub(super) struct Piece {
    pub n: u32,
    pub lang: Option<String>,
    /// How far the listener was behind the live audio when the final job was made, in ms (`Job::behind`).
    pub lag: u32,
    /// How long the final decode took, in ms; 0 when the early decode answered the piece.
    pub decode: u32,
    /// The early decode and the language check that ran since the piece before, in ms.
    pub before: (Option<u32>, Option<u32>),
    /// How finished the piece sounded, 0 to 100 (`turn_judge.rs`).
    pub finished: Option<u8>,
}

/// A decode's answer: the text and the language.
type Decoded = (String, String);

/// An early decode kept for the close: its audio, the language it was asked for, its answer, and the judge's.
struct Cached {
    pcm: Vec<f32>,
    lang: Option<String>,
    res: Decoded,
    finished: Option<f32>,
}

/// A share (0 to 1) in whole percent.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // held to 0..=100 first
fn percent(share: f32) -> u8 {
    (share.clamp(0.0, 1.0) * 100.0).round() as u8
}

pub(super) type OnEarly = Box<dyn Fn(Early) + Send + Sync>;

/// Wraps the real transcriber of a conversation's listening session.
pub(super) struct LangTap {
    inner: Arc<dyn Transcriber>,
    /// Told when an early decode found words.
    on_early: Option<OnEarly>,
    /// The latest early decode.
    early: Mutex<Option<Cached>>,
    /// Final jobs seen so far: the number of the next piece.
    count: AtomicU32,
    /// Numbers of the pieces that will be answered by a `Final` or an `Error` (not the ones that decoded to nothing).
    heard: Mutex<VecDeque<Piece>>,
    /// Shared with the session worker: where a hold is asked for, and the detector's merged count is read.
    hold: Option<Arc<HoldLink>>,
    /// See [`Piece::before`].
    before: Mutex<(Option<u32>, Option<u32>)>,
    /// Hears whether an early piece sounds finished. It only scores: nothing waits or answers sooner because of it.
    judge: Option<Judge>,
}

impl LangTap {
    pub(super) fn new(inner: Arc<dyn Transcriber>, on_early: Option<OnEarly>) -> Self {
        Self { inner, on_early, early: Mutex::new(None), count: AtomicU32::new(0), heard: Mutex::new(VecDeque::new()), hold: None, before: Mutex::default(), judge: None }
    }

    /// Lets the tap ask the session worker to wait longer for a piece that trails off (`converse_hold.rs`).
    pub(super) fn with_hold(mut self, hold: Option<Arc<HoldLink>>) -> Self {
        self.hold = hold;
        self
    }

    pub(super) fn with_judge(mut self, judge: Option<Judge>) -> Self {
        self.judge = judge;
        self
    }

    /// The number of the piece the next `Final` / `Error` event answers, as the actor's own detector numbers it: a piece
    /// the session held through a break in the speech is one piece here and was two there (`Vad::merged`).
    pub(super) fn next_piece(&self) -> Option<Piece> {
        self.heard.lock().ok()?.pop_front()
    }
}

impl Transcriber for LangTap {
    fn detect(&self, pcm: &[f32]) -> Option<Tongue> {
        let began = Instant::now();
        let heard = self.inner.detect(pcm);
        if let Ok(mut b) = self.before.lock() {
            b.1 = Some(ms(began.elapsed()));
        }
        heard
    }

    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        if let Some(loud) = job.early {
            return self.decode_early(job, loud);
        }
        // The same audio in the same language as the early decode: its answer is this job's answer, and the piece is
        // numbered as always. Other audio or another language decodes again; when that decode fails, the early decode of
        // the same piece in the same language stands in (most of the words, not none: what a draft's words did before a
        // conversation stopped making drafts).
        let cached = if job.draft { None } else { self.early.lock().ok().and_then(|mut e| e.take()) };
        let same = cached.as_ref().is_some_and(|c| c.pcm == job.pcm);
        let finished = cached.as_ref().filter(|_| same).and_then(|c| c.finished).map(percent);
        let (hit, spare) = match cached.filter(|c| c.lang == job.lang).map(|c| c.res) {
            Some(res) if same => (Some(res), None),
            other => (None, other),
        };
        let piece = (!job.draft).then(|| self.count.fetch_add(1, Ordering::SeqCst));
        let began = Instant::now();
        let decoded = hit.is_none();
        let res = hit.map_or_else(|| self.inner.transcribe(job).or_else(|e| spare.ok_or(e)), Ok);
        let decode = if decoded { ms(began.elapsed()) } else { 0 };
        // The session answers a final job with `Final` or `Error` unless it decoded to no words: only those are queued.
        let before = self.before.lock().map(|mut b| std::mem::take(&mut *b)).unwrap_or_default();
        let merged = self.hold.as_ref().map_or(0, |h| h.merged());
        if let Some(n) = piece.map(|n| n + merged)
            && !matches!(&res, Ok((text, _)) if text.is_empty())
            && let Ok(mut heard) = self.heard.lock()
        {
            heard.push_back(Piece { n, lang: res.as_ref().ok().map(|r| r.1.clone()), lag: ms(job.behind), decode, before, finished });
        }
        res
    }
}

impl LangTap {
    /// A speculative decode: no piece number, and its answer waits in the cache for the close.
    fn decode_early(&self, job: &Job, loud: u64) -> Result<(String, String), VoiceError> {
        // Both hear the same audio at once, so the judge adds no wait.
        let began = Instant::now();
        let (res, finished) = std::thread::scope(|s| {
            let judged = self.judge.as_ref().map(|j| s.spawn(|| j.finished(&job.pcm)));
            (self.inner.transcribe(job), judged.and_then(|h| h.join().ok().flatten()))
        });
        if let Ok(mut b) = self.before.lock() {
            b.0 = Some(ms(began.elapsed()));
        }
        let res = res?;
        if res.0.trim().is_empty() {
            return Ok(res);
        }
        if let Ok(mut early) = self.early.lock() {
            *early = Some(Cached { pcm: job.pcm.clone(), lang: job.lang.clone(), res: res.clone(), finished });
        }
        // The words stop on a connective or a filler: the person is not done. Wait longer, and start no brain on them.
        if let Some(link) = self.hold.as_ref().filter(|_| trails_off(&namefix::fix(res.0.trim()))) {
            link.ask(HOLD_FRAMES);
            return Ok(res);
        }
        if let Some(on_early) = &self.on_early {
            on_early(Early { text: res.0.clone(), loud, lang: res.1.clone() });
        }
        Ok(res)
    }
}
