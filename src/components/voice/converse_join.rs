//! Join a split turn. A pause longer than 500 ms inside a sentence ends the piece, and the first half becomes a turn: its
//! reply starts, and the second half's `Final` cuts it off before it ever spoke. When that happens the two halves are one
//! question: the new turn asks "first half + second half", the page's line of the first half is replaced (`replaces` on
//! `user_final`), and neither the cancelled reply nor the first half enters the history on its own.
//!
//! Only a reply that has produced no audio is joined (an acknowledgement is not the reply's audio), and only soon after
//! its turn began; a reply that has spoken is cut off as before, by barge-in.

use std::time::{Duration, Instant};

use super::{Actor, clock::CutBy};
use crate::voice::types::ConverseEvent;

/// A reply older than this is a question of its own, however silent it was.
pub(super) const JOIN_WINDOW: Duration = Duration::from_secs(6);

/// Whether the new words continue the turn whose reply is `has_reply`: it has not spoken, and began `age` ago.
#[must_use]
pub(super) fn should_join(has_reply: bool, spoke: bool, age: Duration) -> bool {
    has_reply && !spoke && age <= JOIN_WINDOW
}

impl Actor {
    /// The words of the turn about to start, joined to the turn before when `should_join`: the reply of that turn is
    /// cancelled without a trace in the history. Returns the words to ask and the turn the page's line replaces.
    pub(super) fn join_split(&mut self, text: String) -> (String, Option<u32>) {
        let acked = u32::from(self.ack.acked_turn() == self.reply.as_ref().map(|r| r.turn));
        // What Kun says about the computer has no question behind it to join.
        let Some(r) = self.reply.as_ref().filter(|r| !r.ask.is_empty()) else { return (text, None) };
        if !should_join(true, r.audio_seq > acked, r.began.elapsed()) {
            return (text, None);
        }
        let (turn, ask) = (r.turn, r.ask.clone());
        self.emit(ConverseEvent::BargeIn { session: self.id, turn, heard: None });
        if let Some(r) = self.reply.take() {
            r.cancel.store(true, std::sync::atomic::Ordering::Release);
        }
        self.doing.withdraw(turn);
        let row = self.track.interrupted(Instant::now(), CutBy::More);
        self.logged(row);
        (format!("{ask} {text}"), Some(turn))
    }
}

#[cfg(test)]
#[path = "converse_join_test.rs"]
mod tests;
