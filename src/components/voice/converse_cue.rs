//! Two things a person says that ask for no answer (machine#299): "wait" (Kun goes quiet and waits), and a nod like "yeah"
//! said over Kun's voice (Kun goes on). Only when it is all they said. Pure rules, then what the actor does with them.
//!
//! A nod that goes on for `barge::CUT_FRAMES` has already cut the reply by its sound: its words come back too late.

use super::{
    super::{Actor, clock::CutBy, tap::Piece},
    cuts,
};
use crate::voice::lexicon_common::fold;

/// Said around a cue without changing it.
const FILLER: [&str; 13] = ["ok", "okay", "please", "just", "no", "oh", "kun", "for", "me", "طيب", "يا", "كن", "بس"];
const WAIT: [&str; 7] = ["wait", "hold on", "hang on", "لحظة", "لحظة واحدة", "استنى", "استنا"];
/// A time: "wait" on its own, but an answer when Kun has just asked how long.
const MOMENT: [&str; 14] = [
    "wait a", "one second", "one moment", "one minute", "a second", "a moment", "a minute", "give a second", "give a minute", "wait a second", "wait a minute", "ثانية",
    "ثانية واحدة", "دقيقة",
];
const NOD: [&str; 21] =
    ["yeah", "yes", "yep", "yup", "mm", "mhm", "hm", "hmm", "uh", "huh", "ok", "okay", "right", "sure", "أيوه", "أيوا", "آه", "أها", "طيب", "تمام", "نعم"];
/// More words than this are something said to Kun.
const NOD_WORDS: usize = 3;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(in crate::voice::converse) enum Cue {
    Wait,
    Moment,
    Nod,
}

/// What `text` is when it is only a cue.
pub(in crate::voice::converse) fn cue(text: &str) -> Option<Cue> {
    let is = |list: &[&str], w: &str| list.iter().any(|l| fold(l) == w);
    let words: Vec<String> = cuts::words(text).iter().map(|w| fold(w)).collect();
    let mut core: Vec<&str> = words.iter().map(String::as_str).filter(|w| !is(&FILLER, w)).collect();
    core.dedup();
    let core = core.join(" ");
    if is(&WAIT, &core) {
        return Some(Cue::Wait);
    }
    if is(&MOMENT, &core) {
        return Some(Cue::Moment);
    }
    (!words.is_empty() && words.len() <= NOD_WORDS && words.iter().all(|w| is(&NOD, w))).then_some(Cue::Nod)
}

/// Whether the last thing Kun said is a question: then "yes" is its answer.
pub(super) fn asked(said: &str) -> bool {
    said.trim_end().ends_with(['?', '؟'])
}

impl Actor {
    /// Deals with a final that asks for no answer; `false` when it is a turn.
    pub(super) fn took_cue(&mut self, text: &str, piece: Option<&Piece>) -> bool {
        let asked = asked(&self.spoken.text());
        match cue(text) {
            Some(Cue::Moment) if asked => return false,
            Some(Cue::Wait | Cue::Moment) => {
                self.drop_spec();
                if self.reply.is_some() || self.playing {
                    self.cut_off(CutBy::Words);
                }
            }
            Some(Cue::Nod) if self.playing && piece.is_some_and(|p| self.floor.over.contains(&p.n)) && !asked => {
                self.drop_spec();
                self.release();
            }
            _ => return false,
        }
        tracing::debug!("voice: a cue starts no turn");
        true
    }
}

#[cfg(test)]
#[path = "converse_cue_test.rs"]
mod tests;
