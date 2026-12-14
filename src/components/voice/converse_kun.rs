//! What a turn learns about the brain besides its words: kun's `timing` event and whether the early stream answered. Kept
//! on the open turn and written into its row. Pure, like the clock; a child of `converse_clock.rs` so it sees `Tracker`.

use super::{
    super::super::turnlog::KunTiming,
    Tracker,
};

/// Per open turn: the server's timing (the first one wins) and the early flag.
#[derive(Debug, Default)]
pub(super) struct Mark {
    pub(super) timing: Option<KunTiming>,
    pub(super) early: bool,
}

impl Tracker {
    /// The server's `timing` for the open turn. An empty one, or a second one, is ignored; nothing with no open turn.
    pub fn timing(&mut self, t: KunTiming) {
        if let Some(o) = self.open.as_mut().filter(|o| o.kun.timing.is_none() && !t.is_empty()) {
            o.kun.timing = Some(t);
        }
    }

    /// The open turn is answered by the early stream (the brain was asked before the pause ended).
    pub fn early(&mut self) {
        if let Some(o) = self.open.as_mut() {
            o.kun.early = true;
        }
    }
}
