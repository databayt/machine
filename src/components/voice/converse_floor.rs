//! Who has the floor (machine#231). Kun does not start talking over the person: while their piece is open, or closed
//! and its words are not back yet, no acknowledgement is said and the reply's audio waits on the [`Reply`]. Words that
//! come back cancel that reply (`converse_join.rs` asks both halves as one); a piece with no words lets it play.
//! Once a reply is audible, speech over it cuts it, as before.

use std::time::{Duration, Instant};

use base64::Engine as _;

use super::{
    super::types::{ConverseEvent, SessionEvent},
    Actor, Cmd,
    barge::{self, Rule},
    clock::CutBy,
    io::Speech,
    screen::Look,
    tap::Piece,
    vad,
};

#[path = "converse_cue.rs"]
mod cue;
pub(in crate::voice::converse) use cue::cue as cue_of;
#[path = "converse_cuts.rs"]
mod cuts;
#[path = "converse_echo.rs"]
mod echo;
#[path = "converse_tape.rs"]
mod tape;
pub use tape::Notes;

/// How long after a piece closed its words may still come. A noise gets none, and then the reply plays.
pub(super) const WORDS_WAIT: Duration = Duration::from_millis(800);

/// The state of the floor beyond what the barge detector holds.
#[derive(Default)]
pub(super) struct Floor {
    /// Pieces closed so far.
    closed: u32,
    /// The last closed piece's words are not back yet.
    waiting: bool,
    /// Why each reply was cut, and the recording when the person asked for one.
    cuts: cuts::Cuts,
    tape: Option<tape::Tape>,
    /// Numbers of the recent pieces that overlapped Kun's audible voice (`converse_echo.rs`), and whether the open one has.
    over: Vec<u32>,
    touched: bool,
    /// Where closed pieces go to be scored against the owner's voice (`ear_who.rs`).
    who: Option<crate::voice::ear::who::Feed>,
}

impl Floor {
    pub(super) fn new(notes: Notes, look: &Look) -> Self {
        let tape = notes.tape.map(|dir| tape::Tape::new(dir, look.clone()));
        Self { cuts: cuts::Cuts::new(notes.cuts), tape, who: notes.who, ..Self::default() }
    }

    /// A piece closed: its number.
    pub(super) fn close(&mut self) -> u32 {
        self.closed += 1;
        self.waiting = true;
        if std::mem::take(&mut self.touched) {
            self.over.push(self.closed - 1);
            self.over.drain(..self.over.len().saturating_sub(16));
        }
        self.closed
    }

    /// The words of a piece came back (or an error instead of them).
    pub(super) fn answered(&mut self) {
        self.waiting = false;
    }

    /// The wait for piece `n` is over: no words. Ignored when a later piece closed since.
    pub(super) fn give_up(&mut self, n: u32) {
        if n == self.closed {
            self.waiting = false;
        }
    }
}

impl Actor {
    /// Whether the person is talking, or has just stopped and may be continuing. A muted person is not.
    pub(super) fn talking(&self) -> bool {
        !self.muted && (self.barge.current().is_some() || self.floor.waiting)
    }

    pub(super) fn on_pcm(&mut self, pcm: Vec<f32>) {
        if self.muted || self.stopping {
            return;
        }
        if let Some(tape) = &mut self.floor.tape {
            tape.push(&pcm, self.playing);
        }
        let now = Instant::now();
        // The one gate: both detectors get these marks (`ear.rs`).
        let marks = barge::marks_over_kun(self.ear.push(&pcm), self.playing);
        let outs = self.barge.push_marked(&pcm, &marks);
        let closed = outs.iter().any(|o| matches!(o, vad::Out::Piece(_)));
        self.floor.touched |= self.playing && (closed || self.barge.current().is_some());
        // Whether Kun was audible during the pieces that closed now (`close` takes the flag).
        let over_kun = self.floor.touched;
        for out in &outs {
            if let vad::Out::Piece(p) = out {
                self.track.piece_closed(now, p.len());
                if let Some(who) = self.floor.who.as_ref().filter(|_| !self.look.went_private()) {
                    who.piece(p, over_kun);
                }
                let (n, tx) = (self.floor.close(), self.tx.clone());
                let _ = std::thread::Builder::new().name("kun-floor-wait".into()).spawn(move || {
                    std::thread::sleep(WORDS_WAIT);
                    let _ = tx.send(Cmd::NoWords(n));
                });
            }
        }
        self.void_spec();
        let spoke = closed || self.barge.current().is_some();
        let run = self.barge.take_peak();
        if barge::cuts(&mut self.barged, spoke, self.playing && self.turn > 0, run, Rule::New) {
            self.note_cut(&outs, now);
            self.cut_off(CutBy::Voice(super::launch::frames(run)));
        }
        self.session.feed_marked(pcm, marks);
    }

    /// Writes down the sound that is cutting the reply.
    fn note_cut(&mut self, outs: &[vad::Out], at: Instant) {
        let closed = outs.iter().find_map(|o| if let vad::Out::Piece(p) = o { Some(p.as_slice()) } else { None });
        // Pieces are numbered from 0: the open one is the count so far, one that just closed is the one before.
        let (pcm, piece) = match (self.barge.current(), closed) {
            (Some(open), _) => (open, self.floor.closed),
            (None, Some(p)) => (p, self.floor.closed.saturating_sub(1)),
            (None, None) => return,
        };
        self.floor.cuts.cut(&cuts::Sound { pcm, room: self.barge.floor(), after_ms: self.spoken.playing_ms(at), piece });
        if let Some(tape) = &mut self.floor.tape {
            tape.cut();
        }
    }

    /// The listener answered a piece, with words or an error.
    pub(super) fn on_answer(&mut self, ev: &SessionEvent, piece: Option<&Piece>) {
        self.floor.answered();
        if let (SessionEvent::Final { text, .. }, Some(p)) = (ev, piece) {
            self.floor.cuts.words(p.n, text, &self.spoken.text());
        }
    }

    /// Sends what waits, when the person is not talking; the reply may then be over.
    pub(super) fn release(&mut self) {
        if self.talking() {
            return;
        }
        let Some(r) = self.reply.as_mut() else { return };
        let turn = r.turn;
        for (text, speech) in std::mem::take(&mut r.held) {
            let seq = r.audio_seq;
            r.audio_seq += 1;
            self.spoken.sent(text, speech.secs());
            let event = audio_event(self.id, turn, seq, &speech);
            if self.active.load(std::sync::atomic::Ordering::Acquire) == self.id {
                (self.sink)(event);
            }
        }
        self.maybe_finish(turn);
    }
}

/// One clip as the page takes it: base64 of little-endian i16.
pub(super) fn audio_event(session: u32, turn: u32, seq: u32, speech: &Speech) -> ConverseEvent {
    let bytes: Vec<u8> = speech.pcm.iter().flat_map(|s| s.to_le_bytes()).collect();
    let pcm = base64::engine::general_purpose::STANDARD.encode(bytes);
    ConverseEvent::ReplyAudio { session, turn, seq, sample_rate: speech.sample_rate, pcm }
}

impl Speech {
    /// How long the clip plays.
    #[allow(clippy::cast_precision_loss)] // a clip is a few thousand samples
    pub(super) fn secs(&self) -> f64 {
        self.pcm.len() as f64 / f64::from(self.sample_rate.max(1))
    }
}
