//! Who has the floor (machine#231). Kun does not start talking over the person: while their piece is open, or closed
//! and its words are not back yet, no acknowledgement is said and the reply's audio waits on the [`Reply`]. Words that
//! come back cancel that reply (`converse_join.rs` asks both halves as one); a piece with no words lets it play.
//! Once a reply is audible, speech over it cuts it, as before.

use std::time::{Duration, Instant};

use base64::Engine as _;

use super::{super::types::ConverseEvent, Actor, Cmd, io::Speech, vad};

/// How long after a piece closed its words may still come. A noise gets none, and then the reply plays.
pub(super) const WORDS_WAIT: Duration = Duration::from_millis(800);

/// The state of the floor beyond what the barge detector holds.
#[derive(Default)]
pub(super) struct Floor {
    /// Pieces closed so far.
    closed: u32,
    /// The last closed piece's words are not back yet.
    waiting: bool,
}

impl Floor {
    /// A piece closed: its number.
    pub(super) fn close(&mut self) -> u32 {
        self.closed += 1;
        self.waiting = true;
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
        let now = Instant::now();
        let outs = self.barge.push(&pcm);
        for out in &outs {
            if let vad::Out::Piece(p) = out {
                self.track.piece_closed(now, p.len());
                let (n, tx) = (self.floor.close(), self.tx.clone());
                let _ = std::thread::Builder::new().name("kun-floor-wait".into()).spawn(move || {
                    std::thread::sleep(WORDS_WAIT);
                    let _ = tx.send(Cmd::NoWords(n));
                });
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
