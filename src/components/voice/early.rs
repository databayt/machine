//! The early text of a dictation: people stop talking a moment before they let go of Space, so the page offers what was
//! said as soon as they pause, and it is decoded while the key is still held. At the release the whole clip comes as
//! before; when only quiet followed the offer, the early text is the answer and nothing is decoded again.
//!
//! The page only guesses when to offer (`early-pure.ts`). Whether the early text may stand is decided here, on the audio:
//! one window louder than the room after the offer, and the whole clip is decoded. An unused early text goes nowhere: it
//! is never captured, never sent to a remote engine, and the next offer replaces it.
//!
//! The idea is freefall's push-to-talk (`audio/early.py`, MIT); the code is ours.

use std::sync::{Mutex, PoisonError};

use tokio::sync::watch;

use super::types::Transcript;

/// The length of one level reading.
const WINDOW_MS: usize = 30;
/// Quiet is at most this far above the room...
const ROOM_DB: f32 = 6.0;
/// ...or at most this loud, whatever the room...
const QUIET_DB: f32 = -52.0;
/// ...and never louder than this: a clip with no pause in it has no room to measure.
const LOUD_DB: f32 = -38.0;
/// The level of digital silence.
const NOTHING_DB: f32 = -100.0;

/// The level of each whole window, in dBFS. A last part window counts too, so the end of a word is not missed.
#[allow(clippy::cast_precision_loss)]
fn levels(pcm: &[f32], rate: u32) -> Vec<f32> {
    let step = (rate as usize * WINDOW_MS / 1000).max(1);
    pcm.chunks(step)
        .map(|w| {
            let mean = w.iter().map(|s| s * s).sum::<f32>() / w.len() as f32;
            if mean > 0.0 { (10.0 * mean.log10()).max(NOTHING_DB) } else { NOTHING_DB }
        })
        .collect()
}

/// The loudest a window may be and still be quiet: the room (the quietest tenth of the clip) and a little more.
fn quiet_limit(levels: &[f32]) -> f32 {
    let mut sorted = levels.to_vec();
    sorted.sort_by(f32::total_cmp);
    let room = sorted.get(sorted.len() / 10).copied().unwrap_or(NOTHING_DB);
    (room + ROOM_DB).clamp(QUIET_DB, LOUD_DB)
}

/// Whether nothing but quiet follows sample `from` of the clip.
#[must_use]
pub(super) fn only_quiet_after(pcm: &[f32], from: usize, rate: u32) -> bool {
    let Some(tail) = pcm.get(from..) else { return false };
    let limit = quiet_limit(&levels(pcm, rate));
    levels(tail, rate).iter().all(|db| *db <= limit)
}

/// What an early decode found: `None` while it runs.
type Answer = Option<Transcript>;

struct Offer {
    id: String,
    /// Samples of the clip it covers, at the microphone's rate.
    samples: usize,
    answer: watch::Receiver<Answer>,
}

/// The last early decode, waiting for its release.
#[derive(Default)]
pub(super) struct Early(Mutex<Option<Offer>>);

impl Early {
    pub(super) const fn new() -> Self {
        Self(Mutex::new(None))
    }

    /// Registers an early decode of the first `samples` of dictation `id`, replacing the one before it. The decode's
    /// answer goes into the sender; a sender dropped without one is a decode that failed.
    pub(super) fn offer(&self, id: &str, samples: usize) -> watch::Sender<Answer> {
        let (tx, answer) = watch::channel(None);
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(Offer { id: id.to_owned(), samples, answer });
        tx
    }

    /// The early text of dictation `id` when it covers everything said in `pcm`, waiting for a decode still running.
    /// `None`: decode the whole clip.
    pub(super) async fn take(&self, id: &str, pcm: &[f32], rate: u32) -> Option<Transcript> {
        let mut offer = self.0.lock().unwrap_or_else(PoisonError::into_inner).take().filter(|o| o.id == id)?;
        if !only_quiet_after(pcm, offer.samples, rate) {
            return None;
        }
        let found = offer.answer.wait_for(Option::is_some).await.ok()?.clone()?;
        (!found.text.is_empty()).then_some(Transcript { early: true, ..found })
    }
}

#[cfg(test)]
#[path = "early_test.rs"]
mod tests;
