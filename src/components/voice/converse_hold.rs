//! Patience mid-thought: when the early decode of a piece ends on a connective or a filler ("I want to check, um"), the
//! person is probably not done. The listener (`converse_tap.rs`, on the session worker's own thread) asks the detector
//! to wait longer for this piece, `HOLD_FRAMES` quiet frames in all (900 ms), and no early brain starts on those words.
//!
//! The request travels in a [`HoldLink`] shared by the tap and the session worker (`SessionConfig::hold`): an atomic the
//! worker reads right after the early decode returns, before it feeds the detector another frame, so the hold lands at the
//! same audio position whatever the decode took. The worker also leaves the detector's `merged()` count there, so the
//! turn log can number the pieces of the actor's own detector (which does not hold) the same way.

use std::sync::atomic::{AtomicU32, AtomicUsize, Ordering};

/// Quiet frames a held piece waits for in all (36 x 25 ms = 900 ms).
pub const HOLD_FRAMES: usize = 36;

/// Words that end a thought that is not finished. The Arabic `و` is a word only on its own.
const EN: [&str; 8] = ["and", "but", "so", "because", "um", "uh", "like", "or"];
const AR: [&str; 6] = ["و", "بس", "يعني", "عشان", "لأنو", "لكن"];

/// Whether `text` stops on a connective or a filler. Case and punctuation do not matter; a question is a finished
/// thought ("What do you like?").
#[must_use]
pub fn trails_off(text: &str) -> bool {
    let text = text.trim_end();
    if text.ends_with(['?', '؟']) {
        return false;
    }
    let last = text.split_whitespace().next_back().unwrap_or("").trim_matches(|c: char| !c.is_alphanumeric()).to_lowercase();
    !last.is_empty() && (EN.contains(&last.as_str()) || AR.contains(&last.as_str()))
}

/// What the tap and the session worker share.
#[derive(Debug, Default)]
pub struct HoldLink {
    request: AtomicUsize,
    merged: AtomicU32,
}

impl HoldLink {
    /// Asks the worker to hold the open piece to `frames` quiet frames.
    pub fn ask(&self, frames: usize) {
        self.request.store(frames, Ordering::Release);
    }

    /// The pending request, once.
    pub fn take(&self) -> usize {
        self.request.swap(0, Ordering::AcqRel)
    }

    /// The detector's merged count so far (`Vad::merged`), set by the worker before each final decode.
    pub fn set_merged(&self, n: u64) {
        self.merged.store(u32::try_from(n).unwrap_or(u32::MAX), Ordering::Release);
    }

    pub fn merged(&self) -> u32 {
        self.merged.load(Ordering::Acquire)
    }
}

#[cfg(test)]
#[path = "converse_hold_test.rs"]
mod tests;
