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

use super::{converse::hold::HoldLink, types::SessionEvent, types::VoiceError};

#[path = "session_vad.rs"]
pub mod vad;
#[path = "session_whisper.rs"]
mod whisper;
#[path = "session_slot.rs"]
mod slot;

#[path = "session_job.rs"]
mod job;

#[path = "session_tongue.rs"]
mod tongue;

pub use job::{Job, Transcriber, compose_prompt};
pub use tongue::Listen;
pub use slot::Slot;
pub use whisper::WhisperTranscriber;

/// Where events go (the page's `Channel`, or a collector in tests).
pub type Sink = Arc<dyn Fn(SessionEvent) + Send + Sync>;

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
    /// A conversation's link to the tap: a hold the early decode asks for is applied here (`converse_hold.rs`).
    pub hold: Option<Arc<HoldLink>>,
    /// Audio between interims (16 000 = 1 s).
    pub interim_every: usize,
    /// A first piece this long may fix the language (48 000 = 3 s).
    pub lock_after: usize,
    /// A conversation's language check (`session_tongue.rs`); `None` is dictation, which never runs one.
    pub listen: Option<Listen>,
    /// After stop, the last piece gets this long before the last interim stands in for it.
    pub safety: Duration,
    pub who: Option<super::ear::who::Feed>,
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
            hold: None,
            interim_every: 16_000,
            lock_after: 48_000,
            listen: None,
            safety: Duration::from_secs(8),
            who: None,
        }
    }
}

enum Msg {
    /// Samples, and the speech marks of their whole frames (`ear.rs`) when a gate made them.
    Pcm(Vec<f32>, Option<Vec<vad::Mark>>),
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
        let _ = self.tx.send(Msg::Pcm(pcm, None));
    }

    /// `feed`, with one speech mark per whole frame (`Vad::push_marked`): a conversation's, from its one gate.
    pub fn feed_marked(&self, pcm: Vec<f32>, marks: Vec<vad::Mark>) {
        let _ = self.tx.send(Msg::Pcm(pcm, Some(marks)));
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
        heard: tongue::Heard::default(),
    };
    std::thread::spawn(move || worker.run(&rx));
    SessionHandle { tx, cancelled }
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
    /// What the conversation's language check has done so far (`session_tongue.rs`).
    heard: tongue::Heard,
}

impl Worker {
    fn run(mut self, rx: &Receiver<Msg>) {
        for msg in rx {
            if self.cancelled.load(Ordering::Acquire) {
                return;
            }
            match msg {
                Msg::Pcm(pcm, marks) => self.on_pcm(&pcm, marks.as_deref()),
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

    fn on_pcm(&mut self, pcm: &[f32], marks: Option<&[vad::Mark]>) {
        let session = self.cfg.id;
        self.since_interim += pcm.len();
        let outs = if let Some(m) = marks { self.vad.push_marked(pcm, m) } else { self.vad.push(pcm) };
        for out in outs {
            match out {
                vad::Out::Level(rms) => self.emit(SessionEvent::Level { session, rms }),
                vad::Out::Silent => self.emit(SessionEvent::SilentInput { session }),
                vad::Out::Piece(piece) => {
                    if let Some(link) = &self.cfg.hold {
                        link.set_merged(self.vad.merged());
                    }
                    self.check_language(&piece);
                    let job = self.job(piece, false);
                    let result = self.tr.transcribe(&job);
                    self.settle(&job, result);
                    self.heard.detected = false;
                }
                vad::Out::Early(early) => self.early(early),
            }
        }
        self.check_while_speaking();
        if self.cfg.interims && self.since_interim >= self.cfg.interim_every {
            self.interim();
        }
    }

    fn job(&self, pcm: Vec<f32>, draft: bool) -> Job {
        let detect = self.cfg.listen.is_none() && !draft && self.lang.is_none() && pcm.len() >= self.cfg.lock_after;
        Job { pcm, draft, lang: self.lang.clone(), detect, prompt: compose_prompt(&self.cfg.hot_prompt, &self.tail), early: None }
    }

    /// Decodes the open piece early in its pause. The result goes to the transcriber's own cache, not to the page; a
    /// failure costs nothing (the close decodes as before). The interim clock restarts so a draft cannot delay the close.
    fn early(&mut self, early: vad::Early) {
        self.check_language(&early.piece);
        let job = Job { early: Some(early.loud), ..self.job(early.piece, false) };
        self.since_interim = 0;
        if let Err(e) = self.tr.transcribe(&job) {
            tracing::debug!("voice early decode: {e}");
        }
        // The decode may have asked to wait longer: applied before the next frame, so at the same audio position.
        if let Some(frames) = self.cfg.hold.as_ref().map(|l| l.take()).filter(|n| *n > 0) {
            self.vad.hold(frames);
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
        self.heard_by_who(&job.pcm);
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
