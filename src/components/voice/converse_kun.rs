//! What a turn learns about the brain besides its words: kun's `timing` event and whether the early stream answered. Kept
//! on the open turn and written into its row. Pure, like the clock; a child of `converse_clock.rs` so it sees `Tracker`.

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
}

impl Mark {
    /// The turn's stage times with the final decode's time in `decode`.
    pub(super) fn stages(&self, mut ms: StageMs) -> StageMs {
        ms.decode = self.decode;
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
    /// early decode answered). Nothing with no open turn.
    pub fn listened(&mut self, lag: u32, decode: u32) {
        if let Some(o) = self.open.as_mut() {
            (o.kun.lag, o.kun.decode) = (Some(lag), Some(decode));
        }
    }

    /// The open turn is answered by the early stream (the brain was asked before the pause ended).
    pub fn early(&mut self) {
        if let Some(o) = self.open.as_mut() {
            o.kun.early = true;
        }
    }
}
