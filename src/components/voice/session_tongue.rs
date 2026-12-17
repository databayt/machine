//! A conversation's language check. The session keeps a current language (the page's, at first). While the person is
//! speaking, once the open piece holds `detect_after` samples, ONE detect-only pass runs on it (`Transcriber::detect`, on
//! the worker thread like any decode) and [`decide`] says what to do with the answer. Every decode of a piece is then one
//! pass forced to the current language. Dictation has no `Listen`, so it never gets here.
//!
//! The numbers (stage A, `base`, 8 clips of one speaker): the own language's share of `p(ar) + p(en)` was at least 0.980
//! on the first 1.5 s of every clip and 0.899 on the first second; the raw probability is no use (0.33 on a clip whose
//! share was 0.98). So the two languages are compared, and the switch asks for a wide margin.

use super::Worker;
use crate::voice::engine::Tongue;

impl Worker {
    /// A closed piece of a dictation goes to the voice learner (`ear_who.rs`); a conversation's session has none.
    pub(super) fn heard_by_who(&self, pcm: &[f32]) {
        if let Some(who) = &self.cfg.who {
            who.piece(pcm, false);
        }
    }
}

/// The language check of a conversation: when it runs and how sure it must be to switch.
#[derive(Debug, Clone, Copy)]
pub struct Listen {
    /// Samples the open piece holds before its check runs (24 000 = 1.5 s).
    pub detect_after: usize,
    /// The other language's share of `p(ar) + p(en)` at which the session switches.
    pub switch_at: f32,
    /// A piece that closes without a check, before any language is confirmed, is checked at its close when it holds this
    /// many samples (16 000 = 1 s); shorter, it inherits the current language.
    pub min_close: usize,
}

impl Default for Listen {
    fn default() -> Self {
        Self { detect_after: DETECT_AFTER, switch_at: SWITCH_AT, min_close: MIN_CLOSE }
    }
}

pub(super) const DETECT_AFTER: usize = 24_000;
pub(super) const SWITCH_AT: f32 = 0.80;
pub(super) const MIN_CLOSE: usize = 16_000;

/// What one check says.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Verdict {
    /// The current language wins: it is confirmed.
    Stay,
    /// The other language wins by `switch_at`: switch, and it is confirmed.
    Switch(&'static str),
    /// A thin margin, or neither language was heard: nothing changes, nothing is confirmed.
    Unsure,
}

/// The rule. With no current language yet, the winner is taken when it clears `switch_at`.
#[must_use]
pub(super) fn decide(current: Option<&str>, heard: Option<Tongue>, switch_at: f32) -> Verdict {
    let Some(t) = heard else { return Verdict::Unsure };
    let (Some(ar), Some(en)) = (t.share("ar"), t.share("en")) else { return Verdict::Unsure };
    let (other, share) = match current {
        Some("ar") => ("en", en),
        Some("en") => ("ar", ar),
        _ => return if ar >= switch_at { Verdict::Switch("ar") } else if en >= switch_at { Verdict::Switch("en") } else { Verdict::Unsure },
    };
    if share >= switch_at {
        Verdict::Switch(other)
    } else if share < 0.5 {
        Verdict::Stay
    } else {
        Verdict::Unsure
    }
}

/// The check's state for the open piece and the conversation.
#[derive(Debug, Default)]
pub(super) struct Heard {
    /// A language was confirmed in this conversation.
    confirmed: bool,
    /// The open piece has had its check.
    pub(super) detected: bool,
}

impl Worker {
    /// Behind the live audio with a language already confirmed: the check is not worth the delay.
    fn too_late(&self) -> bool {
        self.heard.confirmed && self.behind() > super::BEHIND_MAX
    }

    /// Runs the check on `pcm` and applies the verdict.
    fn run_check(&mut self, listen: Listen, pcm: &[f32]) {
        self.heard.detected = true;
        match decide(self.lang.as_deref(), self.tr.detect(pcm), listen.switch_at) {
            Verdict::Stay => self.heard.confirmed = true,
            Verdict::Switch(lang) => {
                self.lang = Some(lang.to_owned());
                self.heard.confirmed = true;
            }
            Verdict::Unsure => {}
        }
    }

    /// While the person speaks: the open piece reached `detect_after` and has not been checked.
    pub(super) fn check_while_speaking(&mut self) {
        let Some(listen) = self.cfg.listen else { return };
        if self.heard.detected || self.vad.quiet() > 0 || self.too_late() {
            return;
        }
        let Some(piece) = self.vad.current().filter(|p| p.len() >= listen.detect_after).map(<[f32]>::to_vec) else { return };
        self.run_check(listen, &piece);
    }

    /// A piece is about to be decoded (early or final): one that has not been checked, in a conversation that has not
    /// confirmed a language, is checked now when it holds `min_close` samples. Otherwise it inherits.
    pub(super) fn check_language(&mut self, piece: &[f32]) {
        let Some(listen) = self.cfg.listen else { return };
        if !self.heard.detected && !self.heard.confirmed && piece.len() >= listen.min_close {
            self.run_check(listen, piece);
        }
    }
}

#[cfg(test)]
#[path = "session_tongue_test.rs"]
mod tests;
