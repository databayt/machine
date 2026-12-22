//! What a turn learns about the brain besides its words: kun's `timing` event and whether the early stream answered. Kept
//! on the open turn and written into its row. Pure, like the clock; a child of `converse_clock.rs` so it sees `Tracker`.

use std::time::{Duration, Instant};

use super::{
    super::super::turnlog::{KunTiming, StageMs},
    Tracker,
};

/// Per open turn: the server's timing (the first one wins) and the early flag.
#[derive(Debug, Default)]
pub(super) struct Mark {
    pub(super) timing: Option<KunTiming>,
    pub(super) early: bool,
    /// How far the listener was behind the live audio, and how long the final decode took (ms).
    pub(super) lag: Option<u32>,
    pub(super) decode: Option<u32>,
    /// The early decode and the language check before it (ms).
    pub(super) before: (Option<u32>, Option<u32>),
    pub(super) cut: Option<CutBy>,
    /// How finished the turn judge heard the piece, in percent.
    pub(super) finished: Option<u8>,
}

/// What ended a reply before its end, a fixed code in the turn's row (`cut`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CutBy {
    /// Speech over Kun's audible voice; it had gone on for this long when the cut was made (`converse_barge.rs`).
    Voice(Duration),
    /// The words of a new turn came back while the reply was in flight.
    Words,
    /// The person had not finished: the new words were joined to the ones before (`converse_join.rs`).
    More,
    /// A tap on the orb.
    Tap,
}

impl CutBy {
    pub(super) fn code(self) -> &'static str {
        match self {
            Self::Voice(_) => "voice",
            Self::Words => "words",
            Self::More => "more",
            Self::Tap => "tap",
        }
    }

    /// When the interruption began, for a cut made at `at`.
    pub(super) fn began(self, at: Instant) -> Instant {
        match self {
            Self::Voice(run) => at.checked_sub(run).unwrap_or(at),
            _ => at,
        }
    }
}

impl Mark {
    /// The turn's stage times with the final decode's time in `decode`.
    pub(super) fn stages(&self, mut ms: StageMs) -> StageMs {
        (ms.decode, ms.early_decode, ms.check) = (self.decode, self.before.0, self.before.1);
        ms
    }
}

impl Tracker {
    /// The server's `timing` for the open turn. An empty one, or a second one, is ignored; nothing with no open turn.
    pub fn timing(&mut self, t: KunTiming) {
        if let Some(o) = self.open.as_mut().filter(|o| o.kun.timing.is_none() && !t.is_empty()) {
            o.kun.timing = Some(t);
        }
    }

    /// How the listener did for the open turn's piece: `lag` behind the live audio, `decode` the final decode (0 when the
    /// early decode answered), `before` the early decode and the language check that ran first, `finished` the turn
    /// judge's percent. Nothing with no open turn.
    pub fn listened(&mut self, lag: u32, decode: u32, before: (Option<u32>, Option<u32>), finished: Option<u8>) {
        if let Some(o) = self.open.as_mut() {
            (o.kun.lag, o.kun.decode, o.kun.before, o.kun.finished) = (Some(lag), Some(decode), before, finished);
        }
    }

    /// The open turn is answered by the early stream (the brain was asked before the pause ended).
    pub fn early(&mut self) {
        if let Some(o) = self.open.as_mut() {
            o.kun.early = true;
        }
    }
}
