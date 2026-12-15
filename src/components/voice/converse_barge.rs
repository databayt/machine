//! When sound cuts Kun's reply. Over Kun's own voice a cut needs speech that goes on: a near-continuous run of loud frames
//! (`Vad::take_peak`), not any 250 ms of loudness in one piece. Speech shorter than that still ends as a piece, and when
//! its words come back `start_turn` cuts the reply, so "stop" works. One pure function, used by the actor and by
//! `--voice-eval --ear`, so the eval measures what ships.

/// Loud frames in a row (gaps up to `vad::RUN_GAP` allowed) that cut a reply being heard: 16 x 25 ms = 400 ms.
/// A guess from the plan; needs real recordings (`EVAL.md`).
pub const CUT_FRAMES: usize = 16;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Rule {
    /// Any open piece that counts as speech cuts (before machine#240).
    Old,
    /// Only a run of `CUT_FRAMES` cuts.
    New,
}

/// Whether this push cuts the reply. `barged` is the state between pushes (a cut stands until the speech is over);
/// `spoke`: a piece is open or just closed; `playing`: Kun is audible and a turn exists; `run`: `Vad::take_peak`.
pub fn cuts(barged: &mut bool, spoke: bool, playing: bool, run: usize, rule: Rule) -> bool {
    if !spoke {
        *barged = false;
        return false;
    }
    let cut = playing && !*barged && (rule == Rule::Old || run >= CUT_FRAMES);
    *barged |= cut;
    cut
}

#[cfg(test)]
#[path = "converse_barge_test.rs"]
mod tests;
