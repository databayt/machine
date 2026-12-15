//! What the speech gate says of a frame (`ear.rs`), and a near-continuous run of loud frames: what a cut over Kun's own
//! voice is made of (`converse_barge.rs`).

/// One frame, as the speech gate sees it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mark {
    /// No model looked at it: loudness alone decides, as before there was a gate.
    Unjudged,
    Speech,
    Noise,
}

impl Mark {
    /// The level a frame must pass to be loud. Speech need not stand `ratio` times over the room: the model has told it
    /// from the noise, and with the ratio a soft voice beside a fan was not heard (1 percent of its frames against 96,
    /// `ear_bench_a_voice_in_a_loud_room`). Noise never passes.
    pub(super) fn bar(self, room: f32, ratio: f32, least: f32) -> f32 {
        match self {
            Mark::Unjudged => (room * ratio).max(least),
            Mark::Speech => room.max(least),
            Mark::Noise => f32::INFINITY,
        }
    }
}

/// Quiet frames inside a run of loud ones that do not end it (3 = 75 ms).
pub const RUN_GAP: usize = 3;

/// The loud frames of the current run (gaps up to `RUN_GAP` do not end it) and the most it reached since `take_peak`.
#[derive(Debug, Default)]
pub(super) struct Run {
    len: usize,
    gap: usize,
    peak: usize,
}

impl Run {
    pub(super) fn frame(&mut self, loud: bool) {
        if loud {
            (self.gap, self.len) = (0, self.len + 1);
            self.peak = self.peak.max(self.len);
        } else {
            self.gap += 1;
            self.len *= usize::from(self.gap <= RUN_GAP);
        }
    }

    pub(super) fn take_peak(&mut self) -> usize {
        std::mem::replace(&mut self.peak, self.len)
    }
}
