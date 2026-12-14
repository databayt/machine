//! The "I can't hear you" notice, kept quiet while Kun speaks: echo cancellation can flatten the microphone to zeros
//! while the reply plays, which is not a dead microphone. The notice is held, and when playback ends it is sent only if
//! the microphone is still dead (machine#216). Pure: the actor tells it what happened.

use super::super::session::vad::DEAD;

/// What the actor knows about the dead-mic notice.
#[derive(Debug, Default)]
pub(super) struct Notice {
    /// A notice came while the reply played, and is not sent yet.
    held: bool,
    /// The last mic level the actor saw; `None` before the first.
    rms: Option<f32>,
}

impl Notice {
    /// The microphone level of the moment.
    pub(super) fn level(&mut self, rms: f32) {
        self.rms = Some(rms);
    }

    /// The listener raised the notice. `true`: send it now. While a reply `playing` it is held instead.
    pub(super) fn raised(&mut self, playing: bool) -> bool {
        self.held = self.held || playing;
        !playing
    }

    /// Playback ended. `true`: a held notice is still true (the microphone is still dead), send it. Otherwise it is dropped.
    pub(super) fn played(&mut self) -> bool {
        std::mem::take(&mut self.held) && self.rms.is_none_or(|rms| rms < DEAD)
    }
}

#[cfg(test)]
#[path = "converse_notice_test.rs"]
mod tests;
