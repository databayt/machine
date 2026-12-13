//! The tap between a conversation and its listener: it remembers the language the decoder reports for the last final
//! piece, and numbers the final jobs so the actor can time each turn from its own piece (`converse_clock.rs`). It also
//! keeps the one early decode (`converse_early.rs`): the listener decodes a piece early in its pause, and when the
//! piece closes with the same audio the tap answers the final job from that result instead of decoding it again.

use std::{
    collections::VecDeque,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU32, Ordering},
    },
};

use super::{
    super::{
        namefix,
        session::{Job, Transcriber},
        types::VoiceError,
    },
    hold::{HOLD_FRAMES, HoldLink, trails_off},
};

/// What an early decode found.
pub(super) struct Early {
    pub text: String,
    /// The detector's loud-frame count when the piece was taken (`Job::early`).
    pub loud: u64,
}

/// A decode's answer: the text and the language.
type Decoded = (String, String);

pub(super) type OnEarly = Box<dyn Fn(Early) + Send + Sync>;

/// Wraps the real transcriber of a conversation's listening session.
pub(super) struct LangTap {
    inner: Arc<dyn Transcriber>,
    /// Told when an early decode found words.
    on_early: Option<OnEarly>,
    /// The latest early decode: its audio and its answer.
    early: Mutex<Option<(Vec<f32>, Decoded)>>,
    last: Mutex<Option<String>>,
    /// Final jobs seen so far: the number of the next piece.
    count: AtomicU32,
    /// Numbers of the pieces that will be answered by a `Final` or an `Error` (not the ones that decoded to nothing).
    heard: Mutex<VecDeque<u32>>,
    /// Shared with the session worker: where a hold is asked for, and the detector's merged count is read.
    hold: Option<Arc<HoldLink>>,
}

impl LangTap {
    pub(super) fn new(inner: Arc<dyn Transcriber>, on_early: Option<OnEarly>) -> Self {
        Self { inner, on_early, early: Mutex::new(None), last: Mutex::new(None), count: AtomicU32::new(0), heard: Mutex::new(VecDeque::new()), hold: None }
    }

    /// Lets the tap ask the session worker to wait longer for a piece that trails off (`converse_hold.rs`).
    pub(super) fn with_hold(mut self, hold: Option<Arc<HoldLink>>) -> Self {
        self.hold = hold;
        self
    }

    /// The language the decoder reported for the last final piece.
    pub(super) fn lang(&self) -> Option<String> {
        self.last.lock().ok().and_then(|l| l.clone())
    }

    /// The number of the piece the next `Final` / `Error` event answers, as the actor's own detector numbers it: a piece
    /// the session held through a break in the speech is one piece here and was two there (`Vad::merged`).
    pub(super) fn next_piece(&self) -> Option<u32> {
        self.heard.lock().ok()?.pop_front()
    }
}

impl Transcriber for LangTap {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        if let Some(loud) = job.early {
            return self.decode_early(job, loud);
        }
        // The same audio as the early decode: its answer is this job's answer, and the piece is numbered as always.
        let cached = if job.draft { None } else { self.early.lock().ok().and_then(|mut e| e.take()) };
        let hit = cached.filter(|(pcm, _)| *pcm == job.pcm).map(|(_, res)| res);
        let piece = (!job.draft).then(|| self.count.fetch_add(1, Ordering::SeqCst));
        let res = hit.map_or_else(|| self.inner.transcribe(job), Ok);
        // The session answers a final job with `Final` or `Error` unless it decoded to no words: only those are queued.
        let merged = self.hold.as_ref().map_or(0, |h| h.merged());
        if let Some(n) = piece.map(|n| n + merged)
            && !matches!(&res, Ok((text, _)) if text.is_empty())
            && let Ok(mut heard) = self.heard.lock()
        {
            heard.push_back(n);
        }
        let out = res?;
        if !job.draft && let Ok(mut last) = self.last.lock() {
            *last = Some(out.1.clone());
        }
        Ok(out)
    }
}

impl LangTap {
    /// A speculative decode: no piece number, and its answer waits in the cache for the close.
    fn decode_early(&self, job: &Job, loud: u64) -> Result<(String, String), VoiceError> {
        let res = self.inner.transcribe(job)?;
        if res.0.trim().is_empty() {
            return Ok(res);
        }
        if let Ok(mut last) = self.last.lock() {
            *last = Some(res.1.clone());
        }
        if let Ok(mut early) = self.early.lock() {
            *early = Some((job.pcm.clone(), res.clone()));
        }
        // The words stop on a connective or a filler: the person is not done. Wait longer, and start no brain on them.
        if let Some(link) = self.hold.as_ref().filter(|_| trails_off(&namefix::fix(res.0.trim()))) {
            link.ask(HOLD_FRAMES);
            return Ok(res);
        }
        if let Some(on_early) = &self.on_early {
            on_early(Early { text: res.0.clone(), loud });
        }
        Ok(res)
    }
}
