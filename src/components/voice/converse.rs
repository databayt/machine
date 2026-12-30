//! A live conversation: the streaming session's VAD hears the person, each finished piece is a turn, a brain writes the
//! reply, and it is voiced sentence by sentence. One actor thread owns the turn state; the session worker, the brain
//! (one thread per turn) and the speaker (one thread per turn) talk to it through one channel, so events leave in one
//! order. The listening half is `session::spawn` untouched (its hangover set to 500 ms); a second `Vad` on the same audio
//! only detects speech over the reply (barge-in). Contract: `CONVERSE.md`.

use std::{
    sync::{
        Arc,
        atomic::{AtomicU32, Ordering},
        mpsc::{Receiver, Sender},
    },
    time::Instant,
};

#[path = "converse_ack.rs"] mod ack;
#[path = "converse_barge.rs"] pub mod barge;
#[path = "converse_clock.rs"] pub mod clock;
#[path = "converse_conf.rs"] mod conf;
#[path = "converse_doing.rs"] pub mod doing;
#[path = "converse_lang.rs"] mod lang;
#[path = "converse_early.rs"] mod early;
#[path = "converse_floor.rs"] mod floor;
#[path = "converse_heard.rs"] mod heard;
#[path = "converse_handle.rs"]
mod handle;
#[path = "converse_hold.rs"]
pub mod hold;
#[path = "converse_join.rs"]
mod join;
#[path = "converse_notice.rs"]
mod notice;
#[path = "converse_launch.rs"]
mod launch;
#[path = "converse_reply.rs"]
mod reply;
#[path = "converse_screen.rs"]
pub mod screen;
#[path = "converse_io.rs"]
pub mod io;
#[path = "converse_sound.rs"]
mod sound;
#[path = "converse_split.rs"]
pub mod split;
#[path = "converse_tap.rs"]
mod tap;

pub use conf::{gate, gate_loads, listener, session_config};
pub use lang::script_lang;
pub use floor::Notes;
pub use handle::{CURRENT, ConverseHandle, Current};
pub use launch::spawn;
use reply::Reply;
use io::{Brain, BrainEvent, Speaker, Speech};
use tap::LangTap;

use super::{
    ear::{Ear, Slot},
    session::{SessionConfig, SessionHandle, vad},
    sound::Sound,
    turn_judge::Judge,
    turnlog::TurnRow,
    types::{ChatTurn, ConverseEvent, SessionEvent},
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
    /// Filled in the background when the conversation is in Video (`talk::warm`).
    pub now: io::NowNote,
    /// The screen, the clock's offset and the chat snapshot (`converse_screen.rs`).
    pub look: screen::Look,
    /// The speech model's id, for the turn log.
    pub model: Option<String>,
    /// Where cuts are written down and the conversation recorded.
    pub notes: floor::Notes,
    /// Receives one row per finished turn.
    pub log: Option<TurnLog>,
    /// Say a short acknowledgement when the reply is slow to start (`converse_ack.rs`).
    pub ack: bool,
    pub ear: Slot,
    /// Hears whether the person has finished (`turn_judge.rs`).
    pub judge: Option<Judge>,
    /// What uses the computer (`converse_doing.rs`); none: the conversation only talks.
    pub doer: Option<Arc<dyn doing::Doer>>,
}

impl ConverseConfig {
    #[must_use]
    pub fn new(id: u32, active: Arc<AtomicU32>, hint: Option<String>, hot_prompt: String) -> Self {
        let session = session_config(id, active, hint, hot_prompt);
        Self { session, history: Vec::new(), dept: None, repo: None, sub: None, block: None, now: io::NowNote::default(), look: screen::Look::default(), model: None, notes: floor::Notes::default(), log: None, ack: false, ear: Slot::default(), judge: None, doer: None }
    }
}

enum Cmd {
    Pcm(Vec<f32>),
    Playing(bool),
    /// The conversation has a microphone and a speaker of its own, and how loud Kun is on it (`converse_sound.rs`).
    Sound(Box<dyn Sound>),
    Loud(f32),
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
    /// The wait for the words of closed piece `.0` is over (`converse_floor.rs`).
    NoWords(u32),
    SpeakEnd(u32),
    /// The wait after turn `.0` began are up (`converse_ack.rs`).
    AckDue(u32),
    /// News of request `.0` on the computer.
    Did(u32, doing::News),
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
    now: io::NowNote,
    look: screen::Look,
    history: Vec<ChatTurn>,
    brain: Arc<dyn Brain>,
    speaker: Arc<dyn Speaker>,
    sink: ConverseSink,
    tap: Arc<LangTap>,
    tx: Sender<Cmd>,
    session: SessionHandle,
    barge: vad::Vad,
    ear: Ear,
    playing: bool,
    sound: Option<Box<dyn Sound>>,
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
    /// Whether the person has the floor (`converse_floor.rs`).
    floor: floor::Floor,
    /// What was heard of the latest reply (`converse_heard.rs`).
    spoken: heard::Spoken,
    /// The dead-mic notice, held while a reply plays (`converse_notice.rs`).
    mic: notice::Notice,
    doing: doing::Doing,
}

impl Actor {
    fn run(mut self, rx: &Receiver<Cmd>) {
        for cmd in rx {
            match cmd {
                Cmd::Pcm(pcm) => self.on_pcm(pcm),
                Cmd::Playing(on) => self.on_playing(on),
                Cmd::Sound(sound) => self.on_sound(sound),
                Cmd::Loud(level) => self.on_loud(level),
                Cmd::Mute(on) => {
                    self.on_mute(on);
                    if on {
                        self.drop_spec();
                        self.floor.answered();
                        self.release();
                    }
                }
                Cmd::Interrupt => {
                    self.hush();
                    if self.reply.is_some() {
                        self.cut_off(clock::CutBy::Tap);
                    }
                }
                Cmd::Stop => self.on_stop(),
                Cmd::Cancel => {
                    self.doing.halt();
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
                Cmd::NoWords(piece) => {
                    self.floor.give_up(piece);
                    self.release();
                }
                Cmd::AckDue(turn) => self.on_ack_due(turn),
                Cmd::Did(id, news) => self.on_did(id, news),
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
            self.tell_doing();
        }
    }

    fn emit(&self, ev: ConverseEvent) {
        if self.active.load(Ordering::Acquire) == self.id {
            (self.sink)(ev);
        }
    }

    fn logged(&self, row: Option<TurnRow>) {
        if let (Some(log), Some(mut row)) = (&self.log, row) {
            row.page.clone_from(&self.hint);
            log(row);
        }
    }

    fn flush_log(&mut self) {
        let row = self.track.flush();
        self.logged(row);
    }

    fn on_session(&mut self, ev: SessionEvent) {
        let session = self.id;
        let piece = matches!(ev, SessionEvent::Final { .. } | SessionEvent::Error { .. }).then(|| self.tap.next_piece()).flatten();
        if matches!(ev, SessionEvent::Final { .. } | SessionEvent::Error { .. }) {
            self.on_answer(&ev, piece.as_ref());
        }
        match ev {
            SessionEvent::Level { rms, .. } => {
                self.emit(ConverseEvent::Level { session, rms });
                if self.mic.level(rms) {
                    self.emit(ConverseEvent::SilentInput { session });
                }
            }
            SessionEvent::Interim { text, .. } if !self.stopping => self.emit(ConverseEvent::Interim { session, text }),
            SessionEvent::Final { text, .. } if !self.stopping && !text.trim().is_empty() => self.on_final(text.trim(), piece),
            SessionEvent::SilentInput { .. } => {
                if self.mic.raised(self.playing) {
                    self.emit(ConverseEvent::SilentInput { session });
                }
            }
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
}

#[cfg(test)]
#[path = "converse_test.rs"]
mod tests;
