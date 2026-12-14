//! A sign of listening: when the person has finished and nothing of the reply can be heard yet after 700 ms, Kun says a
//! short "Mm." or "Okay." first. The clips are rendered once, in the background, when the conversation starts.
//!
//! The ack goes to the page as the reply's first `reply_audio`: it takes `seq` 0 and the reply's own sentences follow
//! from `seq` 1, so the page's in-order queue plays it first and gap-free, and nothing about ordering changes. It is not
//! `track.audio`: the turn log's `first_audio` stays the first real sentence (`converse_clock.rs`, `Tracker::ack`).

use std::{
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use base64::Engine as _;

use super::{
    Actor, Cmd,
    io::{Speaker, Speech},
};
use crate::voice::{say_names, types::ConverseEvent};

/// How long after the turn closed with no audio ready before an ack is said.
pub(super) const ACK_AFTER: Duration = Duration::from_millis(700);

/// The acknowledgements, per language.
const CLIPS: [(&str, [&str; 2]); 2] = [("en", ["Mm.", "Okay."]), ("ar", ["طيب.", "أيوه."])];

/// Whether to say an ack: 700 ms have passed since the turn closed, no audio of the reply is ready, the turn before was
/// not acked, and the turn did not adopt an early stream that already has audio.
#[must_use]
pub(super) fn should_ack(closed_at: Instant, now: Instant, first_audio_ready: bool, last_turn_acked: bool, early_adopted: bool) -> bool {
    now.saturating_duration_since(closed_at) >= ACK_AFTER && !first_audio_ready && !last_turn_acked && !early_adopted
}

/// A turn waiting for its 700 ms.
struct Armed {
    turn: u32,
    closed_at: Instant,
    lang: String,
    last_acked: bool,
    /// The turn adopted a stream started in the pause (`converse_early.rs`).
    early_adopted: bool,
}

/// The ack state of one conversation.
#[derive(Default)]
pub(super) struct Ack {
    on: bool,
    clips: Arc<Mutex<Vec<(&'static str, Speech)>>>,
    armed: Option<Armed>,
    acked: Option<u32>,
}

impl Ack {
    /// Off, as tests and any caller that does not ask for it have it.
    pub(super) fn off() -> Self {
        Self::default()
    }

    /// On: renders the clips of `hint`'s language (both when it is unknown) on a background thread.
    pub(super) fn start(speaker: &Arc<dyn Speaker>, hint: Option<&str>) -> Self {
        let ack = Self { on: true, ..Self::default() };
        let (speaker, clips, hint) = (Arc::clone(speaker), Arc::clone(&ack.clips), hint.map(str::to_owned));
        let _ = std::thread::Builder::new().name("kun-ack-render".into()).spawn(move || {
            for (lang, texts) in CLIPS.iter().filter(|(l, _)| hint.as_deref().is_none_or(|h| h == *l)) {
                for text in texts {
                    if let Ok(speech) = speaker.speak(&say_names::for_voice(text, lang), lang)
                        && !speech.pcm.is_empty()
                        && let Ok(mut all) = clips.lock()
                    {
                        all.push((lang, speech));
                    }
                }
            }
        });
        ack
    }

    /// The turn that was acked last, if any.
    pub(super) fn acked_turn(&self) -> Option<u32> {
        self.acked
    }

    /// One clip of `lang`, a different one for each turn.
    fn clip(&self, lang: &str, turn: u32) -> Option<Speech> {
        let all = self.clips.lock().ok()?;
        let of: Vec<&Speech> = all.iter().filter(|(l, _)| *l == lang).map(|(_, s)| s).collect();
        (!of.is_empty()).then(|| of[turn as usize % of.len()].clone())
    }
}

impl Actor {
    /// A turn began: after `ACK_AFTER` the actor is told (`Cmd::AckDue`) and decides then.
    pub(super) fn arm_ack(&mut self, turn: u32, lang: &str, early_adopted: bool) {
        if !self.ack.on {
            return;
        }
        let last_acked = turn > 0 && self.ack.acked == Some(turn - 1);
        self.ack.armed = Some(Armed { turn, closed_at: Instant::now(), lang: lang.to_owned(), last_acked, early_adopted });
        let tx = self.tx.clone();
        let _ = std::thread::Builder::new().name("kun-ack-timer".into()).spawn(move || {
            std::thread::sleep(ACK_AFTER);
            let _ = tx.send(Cmd::AckDue(turn));
        });
    }

    /// The 700 ms of `turn` are up: say the ack when `should_ack` agrees.
    pub(super) fn on_ack_due(&mut self, turn: u32) {
        let Some(armed) = self.ack.armed.take().filter(|a| a.turn == turn) else { return };
        let Some(r) = self.reply.as_mut().filter(|r| r.turn == turn) else { return };
        if self.stopping || !should_ack(armed.closed_at, Instant::now(), r.audio_seq > 0, armed.last_acked, armed.early_adopted && r.audio_seq > 0) {
            return;
        }
        let Some(clip) = self.ack.clip(&armed.lang, turn) else { return };
        let seq = r.audio_seq;
        r.audio_seq += 1;
        self.ack.acked = Some(turn);
        let bytes: Vec<u8> = clip.pcm.iter().flat_map(|s| s.to_le_bytes()).collect();
        #[allow(clippy::cast_precision_loss)] // a clip is a few thousand samples
        let secs = clip.pcm.len() as f64 / f64::from(clip.sample_rate.max(1));
        self.track.ack(Instant::now() + Duration::from_secs_f64(secs));
        let pcm = base64::engine::general_purpose::STANDARD.encode(bytes);
        self.emit(ConverseEvent::ReplyAudio { session: self.id, turn, seq, sample_rate: clip.sample_rate, pcm });
    }
}

#[cfg(test)]
#[path = "converse_ack_test.rs"]
mod tests;
