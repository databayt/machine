//! Kun hearing itself: a final whose piece overlapped Kun's audible voice and whose words are (nearly) Kun's own starts
//! no turn. The speakers can feed the reply back into the microphone as speech the gate cannot tell from a person's.

use super::{
    super::{Actor, tap::Piece},
    cuts,
};

/// Words a final needs before it can count as an echo: two words can be a person saying "yes, okay".
const MIN_WORDS: usize = 3;
/// The percent of its words that are in what Kun just said (80).
const SAME: u8 = 80;

/// Whether `heard` repeats `said`: nearly the same words, and at least half of its neighbouring pairs are neighbours there
/// too. The words alone are not enough: a long reply holds most of the common words of a person's short question.
pub(super) fn is_echo(heard: &str, said: &str) -> bool {
    let (h, s) = (cuts::words(heard), cuts::words(said));
    let pairs = h.windows(2).filter(|p| s.windows(2).any(|q| q == *p)).count();
    h.len() >= MIN_WORDS && cuts::echo(heard, said) >= SAME && pairs * 2 >= h.len() - 1
}

impl Actor {
    /// A final arrived for `piece`: a turn, unless it is Kun's own voice coming back.
    pub(in crate::voice::converse) fn on_final(&mut self, text: &str, piece: Option<Piece>) {
        if piece.as_ref().is_some_and(|p| self.floor.over.contains(&p.n)) && is_echo(text, &self.spoken.text()) {
            tracing::debug!("voice: a final that repeats Kun's own voice starts no turn");
            self.drop_spec();
            self.release();
            return;
        }
        if !self.took_doing(text, piece.as_ref()) && !self.took_cue(text, piece.as_ref()) {
            self.start_turn(text, piece);
        }
    }
}

#[cfg(test)]
#[path = "converse_echo_test.rs"]
mod tests;
