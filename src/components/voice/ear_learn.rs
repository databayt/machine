//! Learning whose voice is the owner's, from pieces of speech heard while using the app (machine#242). Pure: voices in,
//! an owner or nothing out. No file, no model and no clock, so every rule here is a test.
//!
//! A voice is a unit vector (`Voice`); the speaker model's prints are turned into these by the worker (`ear_who.rs`).
//! Pieces are kept as candidates and grouped by average-link clustering. The owner is the group that dictated: the person
//! holding the key is almost always the one speaking. How much a voice talks says nothing: on real recordings a rule that
//! took the biggest group learned the wrong person whenever someone else talked more (`ear_who_real_test.rs`). Once there is an owner, nothing else is kept: the other groups are dropped, and later pieces
//! only refine the owner when they are very alike.
//!
//! This increment only scores. Nothing here refuses, delays or changes a turn or a cut.

use serde::{Deserialize, Serialize};

pub use super::voice::{Source, Voice};

/// Pieces a group needs to be the owner, and the conversations they come from.
pub const MIN_PIECES: usize = 8;
pub const MIN_CONVERSATIONS: usize = 2;
/// Dictation pieces it needs, and how many times those of every other group together.
pub const MIN_DICTATED: usize = 2;
pub const DOMINANCE: usize = 2;
/// Candidates kept; over this the oldest live piece goes first.
pub const MAX_CANDIDATES: usize = 64;
/// Two groups join while their average cosine is at least this (cosine distance at most 0.6, measured in machine#241).
pub const LINK: f32 = 0.4;
/// A later piece refines the owner only when it is this alike the founding prints.
pub const REFINE: f32 = 0.65;
/// The prints the owner is founded on, which stay for good, and the later ones kept beside them.
pub const FOUNDING: usize = 8;
pub const RECENT: usize = 24;
/// The cosine at which a 3 s piece was the owner's, in the measurements of machine#241. Provisional: nothing enforces it.
/// Scores from real conversations will set the real one.
pub const PROVISIONAL_THRESHOLD: f32 = 0.48;

/// One piece of speech heard.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Candidate {
    pub voice: Voice,
    pub source: Source,
    /// The conversation (or dictation) it came from; the start time in milliseconds, so it never repeats across runs.
    pub conv: u64,
    pub secs: f32,
}

/// The groups of `c` by average link: the two closest groups join while their pieces are on average at least `LINK`
/// alike. Biggest group first; each is a list of indexes into `c`.
#[must_use]
#[allow(clippy::cast_precision_loss)] // a group holds at most a few dozen pieces
pub fn groups(c: &[Candidate]) -> Vec<Vec<usize>> {
    let sim = |i: usize, j: usize| c.get(i).zip(c.get(j)).map_or(0.0, |(a, b)| a.voice.like(&b.voice));
    let mut all: Vec<Vec<usize>> = (0..c.len()).map(|i| vec![i]).collect();
    loop {
        let mut best: Option<(f32, usize, usize)> = None;
        for (a, ca) in all.iter().enumerate() {
            for (b, cb) in all.iter().enumerate().skip(a + 1) {
                let total: f32 = ca.iter().flat_map(|&i| cb.iter().map(move |&j| (i, j))).map(|(i, j)| sim(i, j)).sum();
                let avg = total / (ca.len() * cb.len()) as f32;
                if avg >= LINK && best.is_none_or(|(s, ..)| avg > s) {
                    best = Some((avg, a, b));
                }
            }
        }
        let Some((_, a, b)) = best else { break };
        let moved = all.remove(b);
        if let Some(into) = all.get_mut(a) {
            into.extend(moved);
        }
    }
    for g in &mut all {
        g.sort_unstable();
    }
    all.sort_by(|x, y| y.len().cmp(&x.len()).then(x.first().cmp(&y.first())));
    all
}

/// The group with the most dictation pieces (the bigger one on a tie), as indexes into `c`, and how many it holds.
fn dictating(c: &[Candidate]) -> Option<(Vec<usize>, usize)> {
    let dictated = |g: &[usize]| g.iter().filter(|&&i| c.get(i).is_some_and(|x| x.source == Source::Dictation)).count();
    // Biggest first, so the first with the most is the bigger one.
    groups(c).into_iter().map(|g| (dictated(&g), g)).reduce(|best, g| if g.0 > best.0 { g } else { best }).map(|(n, g)| (g, n))
}

/// The owner among `c`, or `None`: the group that dictated, when it has enough dictation pieces, clearly more of them than
/// everyone else together, and enough pieces from enough conversations. With no dictation nobody is ever the owner.
#[must_use]
pub fn find_owner(c: &[Candidate]) -> Option<Owner> {
    let (top, dictated) = dictating(c)?;
    let all = c.iter().filter(|x| x.source == Source::Dictation).count();
    let members: Vec<&Candidate> = top.iter().filter_map(|&i| c.get(i)).collect();
    let mut convs: Vec<u64> = members.iter().map(|m| m.conv).collect();
    convs.sort_unstable();
    convs.dedup();
    let ok = dictated >= MIN_DICTATED && dictated >= DOMINANCE * (all - dictated) && members.len() >= MIN_PIECES && convs.len() >= MIN_CONVERSATIONS;
    ok.then(|| Owner::found(&members.iter().map(|m| &m.voice).collect::<Vec<_>>())).flatten()
}

/// Drops candidates down to `MAX_CANDIDATES`, the oldest live piece first, else the oldest.
pub fn trim(c: &mut Vec<Candidate>) {
    while c.len() > MAX_CANDIDATES {
        let at = c.iter().position(|x| x.source == Source::Live).unwrap_or(0);
        c.remove(at);
    }
}

/// The owner as numbers: the founding prints, which never leave, and the most recent very alike ones.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Owner {
    founding: Vec<Voice>,
    recent: Vec<Voice>,
}

impl Owner {
    /// The owner of a group: the `FOUNDING` prints closest to the group's mean are the founding ones; the rest that are
    /// alike enough (up to `RECENT`) are kept beside them.
    fn found(group: &[&Voice]) -> Option<Self> {
        let centre = Voice::mean(group.iter().copied())?;
        let mut ranked: Vec<&Voice> = group.to_vec();
        ranked.sort_by(|a, b| b.like(&centre).total_cmp(&a.like(&centre)));
        let founding: Vec<Voice> = ranked.iter().take(FOUNDING).map(|v| (*v).clone()).collect();
        let anchor = Voice::mean(founding.iter())?;
        let recent = ranked.iter().skip(FOUNDING).filter(|v| v.like(&anchor) >= REFINE).take(RECENT).map(|v| (*v).clone()).collect();
        Some(Self { founding, recent })
    }

    /// Whether a file's owner is one this code could have made.
    #[must_use]
    pub fn sane(&self) -> bool {
        let dim = self.founding.first().map(Voice::len);
        !self.founding.is_empty() && self.founding.len() <= FOUNDING && self.recent.len() <= RECENT && self.founding.iter().chain(&self.recent).all(|v| Some(v.len()) == dim)
    }

    /// The length of the owner's voices.
    #[must_use]
    pub fn dim(&self) -> Option<usize> {
        self.founding.first().map(Voice::len)
    }

    /// The owner's voice: the mean of every print kept.
    #[must_use]
    pub fn mean(&self) -> Option<Voice> {
        Voice::mean(self.founding.iter().chain(&self.recent))
    }

    /// The fixed point refinement is held to: the mean of the founding prints alone.
    #[must_use]
    pub fn anchor(&self) -> Option<Voice> {
        Voice::mean(self.founding.iter())
    }

    /// How alike `v` is to the owner.
    #[must_use]
    pub fn score(&self, v: &Voice) -> Option<f32> {
        self.mean().map(|m| m.like(v))
    }

    /// Takes `v` into the mean when it is very alike the founding prints, so the mean can move only so far; the oldest
    /// later print leaves when there are too many. Whether it was taken.
    pub fn refine(&mut self, v: &Voice) -> bool {
        if self.anchor().is_none_or(|a| a.like(v) < REFINE) {
            return false;
        }
        self.recent.push(v.clone());
        if self.recent.len() > RECENT {
            self.recent.remove(0);
        }
        true
    }

    /// Prints kept.
    #[must_use]
    pub fn pieces(&self) -> usize {
        self.founding.len() + self.recent.len()
    }
}

/// What one piece did.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Heard {
    /// How alike the piece was to the owner known before it (it does not count towards its own score).
    pub score: Option<f32>,
    /// The state changed and wants saving.
    pub changed: bool,
    /// This piece made the owner known.
    pub founded: bool,
}

/// What has been learned: an owner, or the candidates a later piece may make into one.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct Learner {
    pub owner: Option<Owner>,
    pub candidates: Vec<Candidate>,
}

impl Learner {
    /// One piece of speech. It is scored first. It then teaches only when `learn` (the piece was 3 s or more and Kun
    /// was silent through it): it refines a known owner, or becomes a candidate, and the owner is looked for again. Once
    /// there is one, every candidate is dropped, those outside the owner's group included.
    pub fn hear(&mut self, voice: Voice, source: Source, conv: u64, secs: f32, learn: bool) -> Heard {
        let score = self.owner.as_ref().and_then(|o| o.score(&voice));
        let mut heard = Heard { score, ..Heard::default() };
        if !learn {
            return heard;
        }
        if let Some(owner) = self.owner.as_mut() {
            heard.changed = owner.refine(&voice);
            return heard;
        }
        self.candidates.push(Candidate { voice, source, conv, secs });
        trim(&mut self.candidates);
        heard.changed = true;
        if let Some(owner) = find_owner(&self.candidates) {
            self.owner = Some(owner);
            self.candidates.clear();
            heard.founded = true;
        }
        heard
    }

    /// How much is known: the pieces of the voice that dictated (or the owner's), and the dictation pieces still missing.
    #[must_use]
    pub fn progress(&self) -> (usize, usize) {
        if let Some(o) = &self.owner {
            return (o.pieces(), 0);
        }
        let (group, dictated) = dictating(&self.candidates).unwrap_or_default();
        (group.len(), MIN_DICTATED.saturating_sub(dictated))
    }

    /// Every voice kept has this length (or there are none).
    #[must_use]
    pub fn sane(&self) -> bool {
        let mut dims = self.candidates.iter().map(|c| c.voice.len()).chain(self.owner.iter().filter_map(Owner::dim));
        let first = dims.next();
        self.candidates.len() <= MAX_CANDIDATES && self.owner.as_ref().is_none_or(Owner::sane) && dims.all(|d| Some(d) == first)
    }
}

#[cfg(test)]
#[path = "ear_learn_test.rs"]
mod tests;
