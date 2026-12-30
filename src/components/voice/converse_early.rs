//! The early final: Kun starts thinking before the end-of-turn pause is over. The listener decodes a piece 250 ms into
//! its pause (`session_vad.rs`, `converse_tap.rs`); when that finds words and the pause goes on, the brain starts on
//! them at once, and everything it says is held here, out of the page's sight: no event, no voice, no history.
//!
//! * The piece closes with only quiet since the decode: the held words ARE the turn. `start_turn` adopts the stream,
//!   replays what was held, and the rest flows live. The piece is not decoded a second time (the tap answers).
//! * Speech resumes first, the decode found nothing, or the words differ at the close: the stream is cancelled and
//!   dropped, and the turn runs exactly as without this file.
//!
//! A stream here has its own id, never a turn number: a cancelled brain can still send, and a late event must not
//! find the turn that took its place.

use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::Instant,
};

use super::{
    Actor, Cmd,
    io::{BrainEvent, BrainRequest},
    tap,
};

/// Most events held for a stream that is not yet the turn. A runaway brain is cancelled, not buffered.
const HELD_MAX: usize = 256;

/// A brain started on the early words, until the close takes it or speech drops it.
pub(super) struct Spec {
    id: u32,
    /// What the brain was asked, after the product names were put right: the close adopts it on an equal text.
    text: String,
    lang: String,
    /// The detector's loud-frame count at the decode: more than this means speech resumed.
    loud: u64,
    /// When the words were ready: the turn's `transcript` mark.
    at: Instant,
    cancel: Arc<AtomicBool>,
    /// What the brain said so far, with the moment each event came.
    held: Vec<(Instant, BrainEvent)>,
    ended: bool,
}

impl Actor {
    /// The request for one turn of the brain, as `start_turn` and an early stream both make it.
    pub(super) fn request(&self, text: String, lang: String, cancel: &Arc<AtomicBool>) -> BrainRequest {
        BrainRequest { text, lang, history: self.history.clone(), dept: self.dept.clone(), repo: self.repo.clone(), sub: self.sub.clone(), block: self.block.clone(), now: self.now.get(), screen: self.look.screen(), time: self.look.time(), chat: self.look.chat(), computer: self.doing.ready(), cancel: Arc::clone(cancel) }
    }

    /// The listener's early decode found `e.text` at `at`. Starts a held brain stream when nothing is in the way.
    pub(super) fn on_early(&mut self, e: &tap::Early, at: Instant) {
        self.drop_spec();
        let text = super::super::namefix::fix(e.text.trim());
        // A reply in flight joins the history only when it is cut off, so a stream started now would ask with another history.
        let blocked = self.stopping || self.muted || self.reply.is_some() || text.is_empty();
        // A "wait" or a "yeah" is most often no question: the close decides, and no brain is paid for it early.
        let blocked = blocked || super::floor::cue_of(&text).is_some();
        let blocked = blocked || self.is_doing(&text);
        // Speech since the decode: the person is still talking.
        if blocked || self.barge.loud() != e.loud {
            return;
        }
        let lang = self.lang_of(&text, Some(&e.lang));
        self.spec_seq += 1;
        let id = self.spec_seq;
        let cancel = Arc::new(AtomicBool::new(false));
        let req = self.request(text.clone(), lang.clone(), &cancel);
        let (brain, tx) = (Arc::clone(&self.brain), self.tx.clone());
        std::thread::spawn(move || {
            brain.run(&req, &mut |ev| {
                let _ = tx.send(Cmd::SpecBrain(id, ev, Instant::now()));
            });
            let _ = tx.send(Cmd::SpecEnd(id));
        });
        tracing::debug!("voice early: brain started on the early words");
        self.spec = Some(Spec { id, text, lang, loud: e.loud, at, cancel, held: Vec::new(), ended: false });
    }

    /// Cancels the held stream, if any, and forgets what it said.
    pub(super) fn drop_spec(&mut self) {
        if let Some(s) = self.spec.take() {
            s.cancel.store(true, Ordering::Release);
            tracing::debug!("voice early: brain dropped, {} events unsaid", s.held.len());
        }
    }

    /// After new audio: speech since the decode makes the early words stale.
    pub(super) fn void_spec(&mut self) {
        if self.spec.as_ref().is_some_and(|s| s.loud != self.barge.loud()) {
            self.drop_spec();
        }
    }

    /// The close has `text` in `lang`: hands over the held stream when it asked exactly that, else cancels it.
    pub(super) fn take_early(&mut self, text: &str, lang: &str) -> Option<Spec> {
        let spec = self.spec.take()?;
        if self.reply.is_none() && spec.text == text && spec.lang == lang {
            return Some(spec);
        }
        spec.cancel.store(true, Ordering::Release);
        tracing::debug!("voice early: the words changed, brain dropped");
        None
    }

    /// When the words of an adopted stream were ready (the turn's `transcript`), else `now`.
    pub(super) fn ready_at(spec: Option<&Spec>) -> Instant {
        spec.map_or_else(Instant::now, |s| s.at)
    }

    /// The cancel flag the new turn's reply shares with the adopted stream.
    pub(super) fn cancel_of(spec: &Spec) -> Arc<AtomicBool> {
        Arc::clone(&spec.cancel)
    }

    /// The held stream is the turn `turn`: what it said is replayed (its first words keep their own time), and the
    /// rest of the stream goes straight to the turn.
    pub(super) fn adopt(&mut self, spec: Spec, turn: u32) {
        self.track.early();
        for (at, ev) in spec.held {
            self.on_brain_at(turn, ev, at);
        }
        if spec.ended {
            self.on_brain_end(turn);
        } else {
            self.spec_live = Some((spec.id, turn));
        }
    }

    pub(super) fn on_spec_event(&mut self, id: u32, ev: BrainEvent, at: Instant) {
        if let Some(s) = self.spec.as_mut().filter(|s| s.id == id) {
            s.held.push((at, ev));
            if s.held.len() > HELD_MAX {
                self.drop_spec();
            }
        } else if let Some((_, turn)) = self.spec_live.filter(|(live, _)| *live == id) {
            self.on_brain_at(turn, ev, at);
        }
    }

    pub(super) fn on_spec_end(&mut self, id: u32) {
        if let Some(s) = self.spec.as_mut().filter(|s| s.id == id) {
            s.ended = true;
        } else if let Some((_, turn)) = self.spec_live.filter(|(live, _)| *live == id) {
            self.spec_live = None;
            self.on_brain_end(turn);
        }
    }
}
