//! A live conversation: the streaming session's VAD hears the person, each finished piece is a turn, a brain writes the
//! reply, and it is voiced sentence by sentence. One actor thread owns the turn state; the session worker, the brain
//! (one thread per turn) and the speaker (one thread per turn) talk to it through one channel, so events leave in one
//! order. The listening half is `session::spawn` untouched (its hangover set to 700 ms); a second `Vad` on the same audio
//! only detects speech over the reply (barge-in). Contract: `CONVERSE.md`.

use std::sync::{
    Arc, LazyLock, Mutex,
    atomic::{AtomicBool, AtomicU32, Ordering},
    mpsc::{Receiver, Sender, channel},
};

use base64::Engine as _;

#[path = "converse_io.rs"]
pub mod io;
#[path = "converse_split.rs"]
pub mod split;

use io::{Brain, BrainEvent, BrainRequest, Speaker, Speech};

use super::{
    session::{self, Job, SessionConfig, SessionHandle, Transcriber, vad},
    types::{ChatTurn, ConverseEvent, ReplySource, SessionEvent, VoiceError},
};

pub type ConverseSink = Arc<dyn Fn(ConverseEvent) + Send + Sync>;

/// Quiet frames that end the person's turn (28 x 25 ms = 700 ms).
pub const HANGOVER_FRAMES: usize = 28;
/// The most earlier turns the brain is given.
pub const HISTORY_MAX: usize = 20;

#[derive(Clone)]
pub struct ConverseConfig {
    /// The listening half; `id` and `active` are the session's.
    pub session: SessionConfig,
    pub history: Vec<ChatTurn>,
    pub dept: Option<String>,
    pub repo: Option<String>,
}

impl ConverseConfig {
    #[must_use]
    pub fn new(id: u32, active: Arc<AtomicU32>, hint: Option<String>, hot_prompt: String) -> Self {
        let mut session = SessionConfig::new(id, active, hint, hot_prompt);
        session.vad.hangover = HANGOVER_FRAMES;
        Self { session, history: Vec::new(), dept: None, repo: None }
    }
}

enum Cmd {
    Pcm(Vec<f32>),
    Playing(bool),
    Mute(bool),
    Interrupt,
    Stop,
    Cancel,
    Sess(SessionEvent),
    Brain(u32, BrainEvent),
    BrainEnd(u32),
    Audio(u32, Result<Speech, String>),
    SpeakEnd(u32),
}

/// The page's end of a conversation.
#[derive(Clone)]
pub struct ConverseHandle {
    tx: Sender<Cmd>,
    session: SessionHandle,
}

impl ConverseHandle {
    /// 16 kHz mono samples.
    pub fn feed(&self, pcm: Vec<f32>) {
        let _ = self.tx.send(Cmd::Pcm(pcm));
    }
    /// Whether reply audio is audible now; speech over it counts as barge-in only while `true`.
    pub fn playing(&self, on: bool) {
        let _ = self.tx.send(Cmd::Playing(on));
    }
    pub fn mute(&self, on: bool) {
        let _ = self.tx.send(Cmd::Mute(on));
    }
    /// Cancel the reply in flight.
    pub fn interrupt(&self) {
        let _ = self.tx.send(Cmd::Interrupt);
    }
    /// End the session; `Closed` follows.
    pub fn stop(&self) {
        let _ = self.tx.send(Cmd::Stop);
    }
    /// Drop everything; no more events.
    pub fn cancel(&self) {
        self.session.cancel();
        let _ = self.tx.send(Cmd::Cancel);
    }
    /// The listening half, for the shared session slot (starting a dictation cancels it).
    #[must_use]
    pub fn session(&self) -> SessionHandle {
        self.session.clone()
    }
}

/// The one conversation that is current.
#[derive(Default)]
pub struct Current(Mutex<Option<(u32, ConverseHandle)>>);

impl Current {
    /// Makes `handle` current and cancels the conversation before it.
    pub fn set(&self, id: u32, handle: ConverseHandle) {
        if let Ok(mut cur) = self.0.lock()
            && let Some((_, old)) = cur.replace((id, handle))
        {
            old.cancel();
        }
    }
    /// Cancels the current conversation, if any (a dictation is starting).
    pub fn cancel_all(&self) {
        if let Ok(mut cur) = self.0.lock()
            && let Some((_, old)) = cur.take()
        {
            old.cancel();
        }
    }
    /// Runs `f` on session `id` when it is the current one.
    pub fn with(&self, id: u32, f: impl FnOnce(&ConverseHandle)) {
        if let Ok(cur) = self.0.lock()
            && let Some((cur_id, h)) = cur.as_ref()
            && *cur_id == id
        {
            f(h);
        }
    }
}

pub static CURRENT: LazyLock<Current> = LazyLock::new(Current::default);

/// Remembers the language the decoder reports for the last final piece.
struct LangTap {
    inner: Arc<dyn Transcriber>,
    last: Mutex<Option<String>>,
}

impl Transcriber for LangTap {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        let out = self.inner.transcribe(job)?;
        if !job.draft && let Ok(mut last) = self.last.lock() {
            *last = Some(out.1.clone());
        }
        Ok(out)
    }
}

/// `ar` when most letters are Arabic, else `en`.
#[must_use]
pub fn script_lang(text: &str) -> &'static str {
    let arabic = |c: char| matches!(c, '\u{600}'..='\u{6FF}' | '\u{750}'..='\u{77F}' | '\u{FB50}'..='\u{FDFF}' | '\u{FE70}'..='\u{FEFF}');
    let (ar, all) = text.chars().filter(|c| c.is_alphabetic()).fold((0, 0), |(a, n), c| (a + usize::from(arabic(c)), n + 1));
    if ar * 2 > all { "ar" } else { "en" }
}

/// Starts a conversation: its listening session and its actor thread.
pub fn spawn(cfg: ConverseConfig, tr: Arc<dyn Transcriber>, brain: Arc<dyn Brain>, speaker: Arc<dyn Speaker>, sink: ConverseSink) -> ConverseHandle {
    let (tx, rx) = channel();
    let tap = Arc::new(LangTap { inner: tr, last: Mutex::new(None) });
    let sess_tx = tx.clone();
    let session_sink: session::Sink = Arc::new(move |e| {
        let _ = sess_tx.send(Cmd::Sess(e));
    });
    let session = session::spawn(cfg.session.clone(), tap.clone(), session_sink);
    let actor = Actor {
        id: cfg.session.id,
        active: cfg.session.active,
        hint: cfg.session.hint,
        dept: cfg.dept,
        repo: cfg.repo,
        history: cfg.history,
        brain,
        speaker,
        sink,
        tap,
        tx: tx.clone(),
        session: session.clone(),
        barge: vad::Vad::new(cfg.session.vad),
        playing: false,
        muted: false,
        barged: false,
        stopping: false,
        done: false,
        said_error: false,
        turn: 0,
        reply: None,
    };
    std::thread::spawn(move || actor.run(&rx));
    ConverseHandle { tx, session }
}

/// The reply being written and voiced.
struct Reply {
    turn: u32,
    ask: String,
    cancel: Arc<AtomicBool>,
    split: split::Splitter,
    speak_tx: Option<Sender<String>>,
    text: String,
    source: Option<ReplySource>,
    brain_done: bool,
    speak_done: bool,
    errored: bool,
    audio_seq: u32,
}

#[allow(clippy::struct_excessive_bools)] // independent flags of one state machine
struct Actor {
    id: u32,
    active: Arc<AtomicU32>,
    hint: Option<String>,
    dept: Option<String>,
    repo: Option<String>,
    history: Vec<ChatTurn>,
    brain: Arc<dyn Brain>,
    speaker: Arc<dyn Speaker>,
    sink: ConverseSink,
    tap: Arc<LangTap>,
    tx: Sender<Cmd>,
    session: SessionHandle,
    barge: vad::Vad,
    playing: bool,
    muted: bool,
    barged: bool,
    stopping: bool,
    done: bool,
    said_error: bool,
    turn: u32,
    reply: Option<Reply>,
}

impl Actor {
    fn run(mut self, rx: &Receiver<Cmd>) {
        for cmd in rx {
            match cmd {
                Cmd::Pcm(pcm) => self.on_pcm(pcm),
                Cmd::Playing(on) => self.playing = on,
                Cmd::Mute(on) => self.muted = on,
                Cmd::Interrupt => {
                    if self.reply.is_some() {
                        self.cut_off();
                    }
                }
                Cmd::Stop => {
                    self.stopping = true;
                    self.drop_reply();
                    self.session.stop();
                }
                Cmd::Cancel => {
                    self.drop_reply();
                    return;
                }
                Cmd::Sess(ev) => self.on_session(ev),
                Cmd::Brain(turn, ev) => self.on_brain(turn, ev),
                Cmd::BrainEnd(turn) => self.on_brain_end(turn),
                Cmd::Audio(turn, res) => self.on_audio(turn, res),
                Cmd::SpeakEnd(turn) => {
                    if let Some(r) = self.reply.as_mut().filter(|r| r.turn == turn) {
                        r.speak_done = true;
                    }
                    self.maybe_finish(turn);
                }
            }
            if self.done {
                return;
            }
        }
    }

    fn emit(&self, ev: ConverseEvent) {
        if self.active.load(Ordering::Acquire) == self.id {
            (self.sink)(ev);
        }
    }

    fn on_pcm(&mut self, pcm: Vec<f32>) {
        if self.muted || self.stopping {
            return;
        }
        let spoke = self.barge.push(&pcm).iter().any(|o| matches!(o, vad::Out::Piece(_))) || self.barge.current().is_some();
        if !spoke {
            self.barged = false;
        } else if self.playing && !self.barged && self.turn > 0 {
            self.barged = true;
            self.cut_off();
        }
        self.session.feed(pcm);
    }

    fn on_session(&mut self, ev: SessionEvent) {
        let session = self.id;
        match ev {
            SessionEvent::Level { rms, .. } => self.emit(ConverseEvent::Level { session, rms }),
            SessionEvent::Interim { text, .. } if !self.stopping => self.emit(ConverseEvent::Interim { session, text }),
            SessionEvent::Final { text, .. } if !self.stopping && !text.trim().is_empty() => self.start_turn(text.trim().to_owned()),
            SessionEvent::SilentInput { .. } => self.emit(ConverseEvent::SilentInput { session }),
            SessionEvent::Error { msg, .. } => self.emit(ConverseEvent::Error { session, msg }),
            SessionEvent::Closed { .. } => {
                self.drop_reply();
                self.emit(ConverseEvent::Closed { session });
                self.done = true;
            }
            SessionEvent::Interim { .. } | SessionEvent::Final { .. } | SessionEvent::Endpoint { .. } => {}
        }
    }

    /// The language of a turn: the page's hint, else what the decoder reported, else the script of the text.
    fn lang_of(&self, text: &str) -> String {
        let said = self.tap.last.lock().ok().and_then(|l| l.clone());
        [self.hint.clone(), said].into_iter().flatten().find(|l| l == "ar" || l == "en").unwrap_or_else(|| script_lang(text).to_owned())
    }

    fn start_turn(&mut self, text: String) {
        if self.reply.is_some() {
            self.cut_off();
        }
        self.turn += 1;
        let (session, turn) = (self.id, self.turn);
        let lang = self.lang_of(&text);
        self.emit(ConverseEvent::UserFinal { session, turn, text: text.clone(), lang: lang.clone() });
        self.emit(ConverseEvent::Thinking { session, turn });
        let cancel = Arc::new(AtomicBool::new(false));
        let req = BrainRequest { text: text.clone(), lang: lang.clone(), history: self.history.clone(), dept: self.dept.clone(), repo: self.repo.clone(), cancel: Arc::clone(&cancel) };
        let (brain, tx) = (Arc::clone(&self.brain), self.tx.clone());
        std::thread::spawn(move || {
            brain.run(&req, &mut |ev| {
                let _ = tx.send(Cmd::Brain(turn, ev));
            });
            let _ = tx.send(Cmd::BrainEnd(turn));
        });
        let (speak_tx, speak_rx) = channel::<String>();
        let (speaker, tx, stop) = (Arc::clone(&self.speaker), self.tx.clone(), Arc::clone(&cancel));
        std::thread::spawn(move || {
            for sentence in speak_rx {
                if stop.load(Ordering::Acquire) {
                    break;
                }
                let res = speaker.speak(&sentence, &lang);
                if stop.load(Ordering::Acquire) {
                    break;
                }
                let _ = tx.send(Cmd::Audio(turn, res));
            }
            let _ = tx.send(Cmd::SpeakEnd(turn));
        });
        self.reply = Some(Reply {
            turn,
            ask: text,
            cancel,
            split: split::Splitter::default(),
            speak_tx: Some(speak_tx),
            text: String::new(),
            source: None,
            brain_done: false,
            speak_done: false,
            errored: false,
            audio_seq: 0,
        });
    }

    fn on_brain(&mut self, turn: u32, ev: BrainEvent) {
        let session = self.id;
        let Some(r) = self.reply.as_mut().filter(|r| r.turn == turn) else { return };
        match ev {
            BrainEvent::Delta(text) => {
                r.text.push_str(&text);
                for s in r.split.push(&text) {
                    if let Some(tx) = &r.speak_tx {
                        let _ = tx.send(s);
                    }
                }
                self.emit(ConverseEvent::ReplyDelta { session, turn, text });
            }
            BrainEvent::Handoff { dept, text } => self.emit(ConverseEvent::HandedOff { session, turn, dept, text }),
            BrainEvent::Done(source) => r.source = Some(source),
            BrainEvent::Error(msg) => {
                if !std::mem::replace(&mut r.errored, true) {
                    self.emit(ConverseEvent::Error { session, msg });
                }
            }
        }
    }

    fn on_brain_end(&mut self, turn: u32) {
        let Some(r) = self.reply.as_mut().filter(|r| r.turn == turn) else { return };
        if let (Some(rest), Some(tx)) = (r.split.finish(), &r.speak_tx) {
            let _ = tx.send(rest);
        }
        r.speak_tx = None;
        r.brain_done = true;
        self.maybe_finish(turn);
    }

    fn on_audio(&mut self, turn: u32, res: Result<Speech, String>) {
        let session = self.id;
        let Some(r) = self.reply.as_mut().filter(|r| r.turn == turn) else { return };
        match res {
            Ok(speech) if !speech.pcm.is_empty() => {
                let bytes: Vec<u8> = speech.pcm.iter().flat_map(|s| s.to_le_bytes()).collect();
                let seq = r.audio_seq;
                r.audio_seq += 1;
                let pcm = base64::engine::general_purpose::STANDARD.encode(bytes);
                self.emit(ConverseEvent::ReplyAudio { session, turn, seq, sample_rate: speech.sample_rate, pcm });
            }
            Ok(_) => {}
            Err(msg) => {
                if !std::mem::replace(&mut self.said_error, true) {
                    self.emit(ConverseEvent::Error { session, msg });
                }
            }
        }
    }

    fn maybe_finish(&mut self, turn: u32) {
        if !self.reply.as_ref().is_some_and(|r| r.turn == turn && r.brain_done && r.speak_done) {
            return;
        }
        let source = self.reply.as_ref().and_then(|r| r.source).unwrap_or(ReplySource::None);
        self.drop_reply();
        self.emit(ConverseEvent::ReplyDone { session: self.id, turn, source });
    }

    /// The reply of the current turn is cut off: tell the page, stop the brain and the voice.
    fn cut_off(&mut self) {
        self.emit(ConverseEvent::BargeIn { session: self.id, turn: self.turn });
        self.drop_reply();
    }

    /// Ends the reply in flight without a word to the page; what was said joins the history.
    fn drop_reply(&mut self) {
        let Some(r) = self.reply.take() else { return };
        r.cancel.store(true, Ordering::Release);
        self.history.push(ChatTurn { role: "user".into(), text: r.ask });
        if !r.text.trim().is_empty() {
            self.history.push(ChatTurn { role: "assistant".into(), text: r.text });
        }
        let extra = self.history.len().saturating_sub(HISTORY_MAX);
        self.history.drain(..extra);
    }
}

#[cfg(test)]
#[path = "converse_test.rs"]
mod tests;
