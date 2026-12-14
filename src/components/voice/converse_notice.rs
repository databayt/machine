//! The "I can't hear you" notice, kept quiet while Kun speaks: echo cancellation can flatten the microphone to zeros
//! while the reply plays, which is not a dead microphone. The notice is held, and after playback ends it is sent only if
//! the microphone stays dead for half a second more (machine#216). Pure: the actor tells it what happened.

use super::super::session::vad::DEAD;

/// Dead levels in a row, after playback ends, before a held notice is sent. A level is 50 ms, so this is half a second:
/// long enough that the audio captured while Kun was still speaking has passed.
pub(super) const AFTER: u8 = 10;

/// What the actor knows about the dead-mic notice.
#[derive(Debug, Default)]
pub(super) struct Notice {
    /// A notice came while the reply played, and is not sent yet.
    held: bool,
    /// Playback ended with a held notice: the dead levels counted since. `None` when nothing waits.
    waiting: Option<u8>,
}

impl Notice {
    /// The listener raised the notice. `true`: send it now. While a reply `playing` it is held instead.
    pub(super) fn raised(&mut self, playing: bool) -> bool {
        if playing {
            self.held = true;
        } else {
            self.waiting = None; // it goes out now: nothing is left to wait for
        }
        !playing
    }

    /// Playback started or ended. When it ends a held notice starts waiting; a new reply puts it back on hold.
    pub(super) fn playing(&mut self, on: bool) {
        if on {
            self.held = self.held || self.waiting.take().is_some();
        } else if std::mem::take(&mut self.held) {
            self.waiting = Some(0);
        }
    }

    /// The microphone level of the moment. `true`: a held notice is still true after playback, send it. One live level
    /// drops it: the silence was the reply's echo being cancelled.
    pub(super) fn level(&mut self, rms: f32) -> bool {
        let Some(dead) = self.waiting else { return false };
        if rms >= DEAD {
            self.waiting = None;
            return false;
        }
        let dead = dead.saturating_add(1);
        self.waiting = (dead < AFTER).then_some(dead);
        dead >= AFTER
    }
}

#[cfg(test)]
#[path = "converse_notice_test.rs"]
mod tests;
