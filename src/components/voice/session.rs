//! A streaming dictation session, the way Claude Code's voice mode works but on this computer.
//!
//! The page feeds small 16 kHz PCM chunks. One worker thread per session runs the energy VAD
//! ([`vad`]); at each pause the finished piece is decoded on the final model and sent as `Final`
//! then `Endpoint` (a finished piece never runs again). While someone speaks, the open piece is
//! decoded on the draft model about once a second and sent as `Interim`; a draft that finds the
//! engine busy is skipped (finals win, see `flight`). The language is fixed once per session:
//! the page's hint, else what the first piece of 3 s or more detects. Each piece is prompted with
//! the hotwords and the tail of what was already said. The decoder sits behind [`Transcriber`], so
//! tests and the bench need no microphone and, for tests, no model.

use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU32, Ordering},
        mpsc::{Receiver, Sender, channel},
    },
    time::Duration,
};

use super::{hotwords::PROMPT_MAX_CHARS, types::SessionEvent, types::VoiceError};

#[path = "session_vad.rs"]
pub mod vad;
#[path = "session_whisper.rs"]
mod whisper;
#[path = "session_slot.rs"]
mod slot;

pub use slot::Slot;
pub use whisper::WhisperTranscriber;

/// Where events go (the page's `Channel`, or a collector in tests).
pub type Sink = Arc<dyn Fn(SessionEvent) + Send + Sync>;

/// What one decode is asked for.
#[derive(Debug, Clone)]
pub struct Job {
    /// 16 kHz mono.
    pub pcm: Vec<f32>,
    /// Interim (draft model, may be refused when busy) or final.
    pub draft: bool,
    /// Forced language; `None` lets the model listen.
    pub lang: Option<String>,
    /// Detect the language (the first long piece): the answer's language is what the session locks.
    pub detect: bool,
    pub prompt: String,
    /// A final decode of a piece that is still open, started early in its closing pause (`Some` holds the detector's
    /// `loud()` count when it was taken). It is not a piece of its own: the real final job follows with the same audio
    /// (and may be answered from this result), or with other audio when speech resumed.
    pub early: Option<u64>,
}

/// Blocking speech-to-text, `(text, language)`.
pub trait Transcriber: Send + Sync + 'static {
    /// # Errors
    /// `PartialBusy` for a draft that cannot run now, else any decode failure.
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError>;
}

#[derive(Clone)]
pub struct SessionConfig {
    pub id: u32,
    /// The id of the current session; a session whose id differs is stale and mute.
    pub active: Arc<AtomicU32>,
    /// The page's language (`ar` / `en`), or `None` for auto.
    pub hint: Option<String>,
    /// `hotwords::build_prompt` output.
    pub hot_prompt: String,
    /// Run interims (a draft model is on disk).
    pub interims: bool,
    pub vad: vad::VadConfig,
    /// Audio between interims (16 000 = 1 s).
    pub interim_every: usize,
    /// A first piece this long may fix the language (48 000 = 3 s).
    pub lock_after: usize,
    /// After stop, the last piece gets this long before the last interim stands in for it.
    pub safety: Duration,
}

impl SessionConfig {
    #[must_use]
    pub fn new(id: u32, active: Arc<AtomicU32>, hint: Option<String>, hot_prompt: String) -> Self {
        Self {
            id,
            active,
            hint,
            hot_prompt,
            interims: true,
            vad: vad::VadConfig::default(),
            interim_every: 16_000,
            lock_after: 48_000,
            safety: Duration::from_secs(8),
        }
    }
}

enum Msg {
    Pcm(Vec<f32>),
    Stop,
}

/// The page's end of a running session.
#[derive(Clone)]
pub struct SessionHandle {
    tx: Sender<Msg>,
    cancelled: Arc<AtomicBool>,
}

impl SessionHandle {
    pub fn feed(&self, pcm: Vec<f32>) {
        let _ = self.tx.send(Msg::Pcm(pcm));
    }

    /// Flush the last piece, then `Closed`.
    pub fn stop(&self) {
        let _ = self.tx.send(Msg::Stop);
    }

    /// Drop everything: queued audio, a decode in flight, every later event.
    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::Release);
        let _ = self.tx.send(Msg::Stop);
    }
}

/// Starts the worker thread of a session.
pub fn spawn(cfg: SessionConfig, tr: Arc<dyn Transcriber>, sink: Sink) -> SessionHandle {
    let (tx, rx) = channel();
    let cancelled = Arc::new(AtomicBool::new(false));
    let worker = Worker {
        vad: vad::Vad::new(cfg.vad),
        lang: cfg.hint.clone(),
        cfg,
        tr,
        sink,
        cancelled: Arc::clone(&cancelled),
        seq: 0,
        tail: String::new(),
        last_interim: None,
        since_interim: 0,
    };
    std::thread::spawn(move || worker.run(&rx));
    SessionHandle { tx, cancelled }
}

/// The prompt for a piece: the hotwords, then the tail of the text so far, within `PROMPT_MAX_CHARS`.
#[must_use]
pub fn compose_prompt(hot: &str, tail: &str) -> String {
    let room = PROMPT_MAX_CHARS.saturating_sub(hot.chars().count() + 1);
    let skip = tail.chars().count().saturating_sub(room);
    let tail: String = tail.chars().skip(skip).collect();
    let tail = tail.trim();
    match (hot.is_empty(), tail.is_empty()) {
        (_, true) => hot.to_owned(),
        (true, false) => tail.to_owned(),
        (false, false) => format!("{hot} {tail}"),
    }
}

/// How much of the finished text carries into the next piece's prompt.
const TAIL_KEEP: usize = 200;

struct Worker {
    cfg: SessionConfig,
    tr: Arc<dyn Transcriber>,
    sink: Sink,
    cancelled: Arc<AtomicBool>,
    vad: vad::Vad,
    /// Locked once known: the hint, or the first long piece's language.
    lang: Option<String>,
    seq: u32,
    tail: String,
    last_interim: Option<String>,
    since_interim: usize,
}

impl Worker {
    fn run(mut self, rx: &Receiver<Msg>) {
        for msg in rx {
            if self.cancelled.load(Ordering::Acquire) {
                return;
            }
            match msg {
                Msg::Pcm(pcm) => self.on_pcm(&pcm),
                Msg::Stop => {
                    self.finish();
                    return;
                }
            }
        }
    }

    fn emit(&self, ev: SessionEvent) {
        if self.cfg.active.load(Ordering::Acquire) == self.cfg.id && !self.cancelled.load(Ordering::Acquire) {
            (self.sink)(ev);
        }
    }

    fn on_pcm(&mut self, pcm: &[f32]) {
        let session = self.cfg.id;
        self.since_interim += pcm.len();
        for out in self.vad.push(pcm) {
            match out {
                vad::Out::Level(rms) => self.emit(SessionEvent::Level { session, rms }),
                vad::Out::Silent => self.emit(SessionEvent::SilentInput { session }),
                vad::Out::Piece(piece) => {
                    let job = self.job(piece, false);
                    let result = self.tr.transcribe(&job);
                    self.settle(&job, result);
                }
                vad::Out::Early(early) => self.early(early),
            }
        }
        if self.cfg.interims && self.since_interim >= self.cfg.interim_every {
            self.interim();
        }
    }

    fn job(&self, pcm: Vec<f32>, draft: bool) -> Job {
        let detect = !draft && self.lang.is_none() && pcm.len() >= self.cfg.lock_after;
        Job { pcm, draft, lang: self.lang.clone(), detect, prompt: compose_prompt(&self.cfg.hot_prompt, &self.tail), early: None }
    }

    /// Decodes the open piece early in its pause. The result goes to the transcriber's own cache, not to the page; a
    /// failure costs nothing (the close decodes as before). The interim clock restarts so a draft cannot delay the close.
    fn early(&mut self, early: vad::Early) {
        let job = Job { early: Some(early.loud), ..self.job(early.piece, false) };
        self.since_interim = 0;
        if let Err(e) = self.tr.transcribe(&job) {
            tracing::debug!("voice early decode: {e}");
        }
    }

    fn interim(&mut self) {
        let Some(piece) = self.vad.current().map(<[f32]>::to_vec) else { return };
        self.since_interim = 0;
        match self.tr.transcribe(&self.job(piece, true)) {
            Ok((text, _)) if !text.is_empty() => {
                self.last_interim = Some(text.clone());
                self.emit(SessionEvent::Interim { session: self.cfg.id, text });
            }
            Err(VoiceError::PartialBusy) | Ok(_) => {}
            Err(e) => tracing::warn!("voice interim: {e}"),
        }
    }

    /// A piece's result: lock the language, send `Final` + `Endpoint`, or say why not.
    fn settle(&mut self, job: &Job, result: Result<(String, String), VoiceError>) {
        let session = self.cfg.id;
        self.since_interim = 0;
        let interim = self.last_interim.take();
        match result {
            Ok((text, lang)) => {
                if job.detect && self.lang.is_none() {
                    self.lang = Some(lang);
                }
                self.finish_piece(text);
            }
            Err(e) => match interim {
                Some(text) => self.finish_piece(text),
                None => self.emit(SessionEvent::Error { session, msg: e.to_string() }),
            },
        }
    }

    fn finish_piece(&mut self, text: String) {
        if text.is_empty() {
            return;
        }
        let session = self.cfg.id;
        self.tail.push(' ');
        self.tail.push_str(&text);
        let skip = self.tail.chars().count().saturating_sub(TAIL_KEEP);
        self.tail = self.tail.chars().skip(skip).collect();
        self.emit(SessionEvent::Final { session, seq: self.seq, text });
        self.emit(SessionEvent::Endpoint { session });
        self.seq += 1;
    }

    /// Stop: only the last piece is decoded. When it takes longer than `safety`, or fails, the last
    /// interim stands in for it.
    fn finish(&mut self) {
        if let Some(piece) = self.vad.flush() {
            let job = self.job(piece, false);
            let (tx, rx) = channel();
            let (tr, work) = (Arc::clone(&self.tr), job.clone());
            std::thread::spawn(move || {
                let _ = tx.send(tr.transcribe(&work));
            });
            let result = rx.recv_timeout(self.cfg.safety).unwrap_or_else(|_| Err(VoiceError::Whisper("the last piece timed out".into())));
            self.settle(&job, result);
        }
        self.emit(SessionEvent::Closed { session: self.cfg.id });
    }
}

#[cfg(test)]
#[path = "session_test.rs"]
mod tests;
