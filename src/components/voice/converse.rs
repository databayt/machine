//! A live conversation: the streaming session's VAD hears the person, each finished piece is a turn, a brain writes the
//! reply, and it is voiced sentence by sentence. One actor thread owns the turn state; the session worker, the brain
//! (one thread per turn) and the speaker (one thread per turn) talk to it through one channel, so events leave in one
//! order. The listening half is `session::spawn` untouched (its hangover set to 500 ms); a second `Vad` on the same audio
//! only detects speech over the reply (barge-in). Contract: `CONVERSE.md`.

use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU32, Ordering},
        mpsc::{Receiver, Sender, channel},
    },
    time::{Duration, Instant},
};

use base64::Engine as _;

#[path = "converse_ack.rs"]
mod ack;
#[path = "converse_clock.rs"]
pub mod clock;
#[path = "converse_early.rs"]
mod early;
#[path = "converse_handle.rs"]
mod handle;
#[path = "converse_hold.rs"]
pub mod hold;
#[path = "converse_join.rs"]
mod join;
#[path = "converse_io.rs"]
pub mod io;
#[path = "converse_split.rs"]
pub mod split;
#[path = "converse_tap.rs"]
mod tap;

pub use handle::{CURRENT, ConverseHandle, Current};
use io::{Brain, BrainEvent, Speaker, Speech};
use tap::LangTap;

use super::{
    session::{self, SessionConfig, SessionHandle, Transcriber, vad},
    turnlog::TurnRow,
    types::{ChatTurn, ConverseEvent, ReplySource, SessionEvent},
};

pub type ConverseSink = Arc<dyn Fn(ConverseEvent) + Send + Sync>;
/// Where a finished turn's row of numbers goes.
pub type TurnLog = Arc<dyn Fn(TurnRow) + Send + Sync>;

/// Quiet frames that end the person's turn (20 x 25 ms = 500 ms, the voice plan's end-of-turn budget; was 700 ms).
pub const HANGOVER_FRAMES: usize = 20;
/// Quiet frames into a pause at which the piece is decoded early (10 x 25 ms = 250 ms), while the pause goes on.
pub const EARLY_FRAMES: usize = 10;
/// The most earlier turns the brain is given.
pub const HISTORY_MAX: usize = 20;

#[derive(Clone)]
pub struct ConverseConfig {
    /// The listening half; `id` and `active` are the session's.
    pub session: SessionConfig,
    pub history: Vec<ChatTurn>,
    pub dept: Option<String>,
    pub repo: Option<String>,
    pub sub: Option<String>,
    pub block: Option<String>,
    /// The speech model's id, for the turn log.
    pub model: Option<String>,
    /// Receives one row per finished turn.
    pub log: Option<TurnLog>,
    /// Say a short acknowledgement when the reply is slow to start (`converse_ack.rs`).
    pub ack: bool,
}

impl ConverseConfig {
    #[must_use]
    pub fn new(id: u32, active: Arc<AtomicU32>, hint: Option<String>, hot_prompt: String) -> Self {
        let mut session = SessionConfig::new(id, active, hint, hot_prompt);
        session.vad.hangover = HANGOVER_FRAMES;
        session.vad.early = EARLY_FRAMES;
        session.hold = Some(Arc::new(hold::HoldLink::default()));
        Self { session, history: Vec::new(), dept: None, repo: None, sub: None, block: None, model: None, log: None, ack: false }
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
    /// The listener's early decode found words (`converse_early.rs`).
    Early(tap::Early, Instant),
    /// An event / the end of an early brain stream, by stream id, with the moment it came.
    SpecBrain(u32, BrainEvent, Instant),
    SpecEnd(u32),
    Audio(u32, Result<Speech, String>),
    SpeakEnd(u32),
    /// The 700 ms after turn `.0` began are up (`converse_ack.rs`).
    AckDue(u32),
}

/// `ar` when most letters are Arabic, else `en`.
#[must_use]
pub fn script_lang(text: &str) -> &'static str {
    let arabic = |c: char| matches!(c, '\u{600}'..='\u{6FF}' | '\u{750}'..='\u{77F}' | '\u{FB50}'..='\u{FDFF}' | '\u{FE70}'..='\u{FEFF}');
    let (ar, all) = text.chars().filter(|c| c.is_alphabetic()).fold((0, 0), |(a, n), c| (a + usize::from(arabic(c)), n + 1));
    if ar * 2 > all { "ar" } else { "en" }
}

/// `n` detector frames as a duration.
fn frames(n: usize) -> Duration {
    Duration::from_micros(u64::try_from(n * vad::FRAME).unwrap_or(0) * 1_000_000 / 16_000)
}

/// Starts a conversation: its listening session and its actor thread.
pub fn spawn(cfg: ConverseConfig, tr: Arc<dyn Transcriber>, brain: Arc<dyn Brain>, speaker: Arc<dyn Speaker>, sink: ConverseSink) -> ConverseHandle {
    let (tx, rx) = channel();
    let early_tx = tx.clone();
    let on_early: tap::OnEarly = Box::new(move |e| {
        let _ = early_tx.send(Cmd::Early(e, Instant::now()));
    });
    let tap = Arc::new(LangTap::new(tr, (cfg.session.vad.early > 0).then_some(on_early)).with_hold(cfg.session.hold.clone()));
    let v = cfg.session.vad;
    let track = clock::Tracker::new(frames(v.hangover), frames(v.min_speech), v.max_piece, cfg.model);
    let sess_tx = tx.clone();
    let session_sink: session::Sink = Arc::new(move |e| {
        let _ = sess_tx.send(Cmd::Sess(e));
    });
    let session = session::spawn(cfg.session.clone(), tap.clone(), session_sink);
    let ack = if cfg.ack { ack::Ack::start(&speaker, cfg.session.hint.as_deref()) } else { ack::Ack::off() };
    let actor = Actor {
        id: cfg.session.id,
        active: cfg.session.active,
        hint: cfg.session.hint,
        dept: cfg.dept,
        repo: cfg.repo,
        sub: cfg.sub,
        block: cfg.block,
        history: cfg.history,
        brain,
        speaker,
        sink,
        tap,
        tx: tx.clone(),
        session: session.clone(),
        // The same detector as the listener's, minus the early offer: it only needs to hear speech.
        barge: vad::Vad::new(vad::VadConfig { early: 0, ..cfg.session.vad }),
        playing: false,
        muted: false,
        barged: false,
        stopping: false,
        done: false,
        said_error: false,
        turn: 0,
        reply: None,
        spec: None,
        spec_seq: 0,
        spec_live: None,
        track,
        log: cfg.log,
        ack,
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
    /// When the turn began (`converse_join.rs`).
    began: Instant,
}

#[allow(clippy::struct_excessive_bools)] // independent flags of one state machine
struct Actor {
    id: u32,
    active: Arc<AtomicU32>,
    hint: Option<String>,
    dept: Option<String>,
    repo: Option<String>,
    sub: Option<String>,
    block: Option<String>,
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
    /// A brain started on the early words, held until the close (`converse_early.rs`).
    spec: Option<early::Spec>,
    spec_seq: u32,
    /// An adopted early stream still running: (stream id, turn).
    spec_live: Option<(u32, u32)>,
    track: clock::Tracker,
    log: Option<TurnLog>,
    ack: ack::Ack,
}

impl Actor {
    fn run(mut self, rx: &Receiver<Cmd>) {
        for cmd in rx {
            match cmd {
                Cmd::Pcm(pcm) => self.on_pcm(pcm),
                Cmd::Playing(on) => {
                    self.playing = on;
                    let row = self.track.playing(on, Instant::now());
                    self.logged(row);
                }
                Cmd::Mute(on) => {
                    self.muted = on;
                    if on {
                        self.drop_spec();
                    }
                }
                Cmd::Interrupt => {
                    if self.reply.is_some() {
                        self.cut_off(false);
                    }
                }
                Cmd::Stop => {
                    self.stopping = true;
                    self.drop_spec();
                    self.drop_reply();
                    self.flush_log();
                    self.session.stop();
                }
                Cmd::Cancel => {
                    self.drop_spec();
                    self.drop_reply();
                    self.flush_log();
                    return;
                }
                Cmd::Sess(ev) => self.on_session(ev),
                Cmd::Brain(turn, ev) => self.on_brain(turn, ev),
                Cmd::BrainEnd(turn) => self.on_brain_end(turn),
                Cmd::Early(e, at) => self.on_early(&e, at),
                Cmd::SpecBrain(id, ev, at) => self.on_spec_event(id, ev, at),
                Cmd::SpecEnd(id) => self.on_spec_end(id),
                Cmd::Audio(turn, res) => self.on_audio(turn, res),
                Cmd::AckDue(turn) => self.on_ack_due(turn),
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

    fn logged(&self, row: Option<TurnRow>) {
        if let (Some(log), Some(row)) = (&self.log, row) {
            log(row);
        }
    }

    fn flush_log(&mut self) {
        let row = self.track.flush();
        self.logged(row);
    }

    fn on_pcm(&mut self, pcm: Vec<f32>) {
        if self.muted || self.stopping {
            return;
        }
        let now = Instant::now();
        let outs = self.barge.push(&pcm);
        for out in &outs {
            if let vad::Out::Piece(p) = out {
                self.track.piece_closed(now, p.len());
            }
        }
        self.void_spec();
        let spoke = outs.iter().any(|o| matches!(o, vad::Out::Piece(_))) || self.barge.current().is_some();
        if !spoke {
            self.barged = false;
        } else if self.playing && !self.barged && self.turn > 0 {
            self.barged = true;
            self.cut_off(true);
        }
        self.session.feed(pcm);
    }

    fn on_session(&mut self, ev: SessionEvent) {
        let session = self.id;
        let piece = matches!(ev, SessionEvent::Final { .. } | SessionEvent::Error { .. }).then(|| self.tap.next_piece()).flatten();
        match ev {
            SessionEvent::Level { rms, .. } => self.emit(ConverseEvent::Level { session, rms }),
            SessionEvent::Interim { text, .. } if !self.stopping => self.emit(ConverseEvent::Interim { session, text }),
            SessionEvent::Final { text, .. } if !self.stopping && !text.trim().is_empty() => self.start_turn(text.trim(), piece),
            SessionEvent::SilentInput { .. } => self.emit(ConverseEvent::SilentInput { session }),
            SessionEvent::Error { msg, .. } => self.emit(ConverseEvent::Error { session, msg }),
            SessionEvent::Closed { .. } => {
                self.drop_spec();
                self.drop_reply();
                self.flush_log();
                self.emit(ConverseEvent::Closed { session });
                self.done = true;
            }
            SessionEvent::Interim { .. } | SessionEvent::Final { .. } | SessionEvent::Endpoint { .. } => {}
        }
    }

    /// The language of a turn: the page's hint, else what the decoder reported, else the script of the text.
    fn lang_of(&self, text: &str) -> String {
        let said = self.tap.lang();
        [self.hint.clone(), said].into_iter().flatten().find(|l| l == "ar" || l == "en").unwrap_or_else(|| script_lang(text).to_owned())
    }

    fn start_turn(&mut self, text: &str, piece: Option<u32>) {
        // Product names the speech model missed ("data bait") are put right before the page and the brain see them.
        let text = super::namefix::fix(text);
        // A sentence split by a long pause: the first half's silent reply is dropped and the halves are asked together.
        let (text, replaces) = self.join_split(text);
        let lang = self.lang_of(&text);
        // Words the brain already works on (the early final): only when this is exactly what it was asked.
        let early = self.take_early(&text, &lang);
        if self.reply.is_some() {
            self.cut_off(false);
        }
        self.turn += 1;
        let (session, turn) = (self.id, self.turn);
        let row = self.track.turn(piece, Self::ready_at(early.as_ref()), &lang);
        self.logged(row);
        self.emit(ConverseEvent::UserFinal { session, turn, text: text.clone(), lang: lang.clone(), replaces });
        self.emit(ConverseEvent::Thinking { session, turn });
        self.arm_ack(turn, &lang, early.is_some());
        let cancel = early.as_ref().map_or_else(|| Arc::new(AtomicBool::new(false)), Self::cancel_of);
        if early.is_none() {
            let req = self.request(text.clone(), lang.clone(), &cancel);
            let (brain, tx) = (Arc::clone(&self.brain), self.tx.clone());
            std::thread::spawn(move || {
                brain.run(&req, &mut |ev| {
                    let _ = tx.send(Cmd::Brain(turn, ev));
                });
                let _ = tx.send(Cmd::BrainEnd(turn));
            });
        }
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
            began: Instant::now(),
        });
        if let Some(spec) = early {
            self.adopt(spec, turn);
        }
    }

    fn on_brain(&mut self, turn: u32, ev: BrainEvent) {
        self.on_brain_at(turn, ev, Instant::now());
    }

    /// `at` is when the brain said it: for an early stream that is before the turn began, and `first_token` keeps it.
    /// A sentence is stamped when it is handed to the voice, which is now.
    fn on_brain_at(&mut self, turn: u32, ev: BrainEvent, at: Instant) {
        let (session, now) = (self.id, Instant::now());
        let Some(r) = self.reply.as_mut().filter(|r| r.turn == turn) else { return };
        match ev {
            BrainEvent::Delta(text) => {
                self.track.mark(clock::Stage::FirstToken, at);
                r.text.push_str(&text);
                for s in r.split.push(&text) {
                    if let Some(tx) = &r.speak_tx {
                        let _ = tx.send(s);
                        self.track.mark(clock::Stage::FirstSentence, now);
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
            self.track.mark(clock::Stage::FirstSentence, Instant::now());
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
                self.track.audio(Instant::now());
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
        let row = self.track.reply_done(source);
        self.logged(row);
        self.emit(ConverseEvent::ReplyDone { session: self.id, turn, source });
    }

    /// The reply of the current turn is cut off: tell the page, stop the brain and the voice.
    fn cut_off(&mut self, by_voice: bool) {
        self.emit(ConverseEvent::BargeIn { session: self.id, turn: self.turn });
        self.drop_reply();
        let row = self.track.interrupted(Instant::now(), by_voice);
        self.logged(row);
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
