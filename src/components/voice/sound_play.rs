//! The sentences Kun is saying, in order, read out at the speaker's rate one sample at a time, so a new device in the
//! middle of a sentence goes on where the last one stopped.

use std::{collections::VecDeque, f64::consts::PI};

use crate::voice::converse::io::Speech;

/// Samples on each side of a point that make it up, and the steps between two samples the table holds.
const SIDE: usize = 12;
const STEPS: usize = 512;

/// A windowed sinc: speech at 22 or 24 kHz to the speaker's rate with no image above it.
struct Kernel {
    ratio: f64,
    table: Vec<f32>,
}

impl Kernel {
    /// `ratio` is source samples per output sample. Going down, the cut is at the new rate's half.
    #[allow(clippy::cast_precision_loss, clippy::cast_possible_truncation)]
    fn new(ratio: f64) -> Self {
        let cut = (1.0 / ratio).min(1.0);
        let table = (0..STEPS * 2 * SIDE)
            .map(|i| {
                let d = (i % (2 * SIDE)) as f64 - (SIDE as f64 - 1.0) - (i / (2 * SIDE)) as f64 / STEPS as f64;
                let x = PI * d * cut;
                let sinc = if x.abs() < 1e-9 { 1.0 } else { x.sin() / x };
                (cut * sinc * (0.5 + 0.5 * (PI * d / (SIDE as f64 + 1.0)).cos())) as f32
            })
            .collect();
        Self { ratio, table }
    }

    /// The value of `pcm` at `at`, silence beyond its ends.
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss, clippy::cast_precision_loss)]
    fn at(&self, pcm: &[i16], at: f64) -> f32 {
        let (base, step) = (at as usize, ((at.fract() * STEPS as f64) as usize).min(STEPS - 1));
        let taps = &self.table[step * 2 * SIDE..(step + 1) * 2 * SIDE];
        let sum: f32 = taps.iter().enumerate().filter_map(|(i, w)| pcm.get((base + i).checked_sub(SIDE - 1)?).map(|s| f32::from(*s) * w)).sum();
        sum / 32_768.0
    }
}

#[derive(Default)]
pub(super) struct Player {
    queue: VecDeque<Speech>,
    /// Where in the first clip the next sample is.
    at: f64,
    kernel: Option<Kernel>,
}

impl Player {
    pub(super) fn push(&mut self, speech: Speech) {
        if !speech.pcm.is_empty() && speech.sample_rate > 0 {
            self.queue.push_back(speech);
        }
    }

    pub(super) fn clear(&mut self) {
        self.queue.clear();
        self.at = 0.0;
    }

    pub(super) fn is_empty(&self) -> bool {
        self.queue.is_empty()
    }

    /// The next sample at `rate`, or nothing when everything was said.
    #[allow(clippy::cast_precision_loss)]
    pub(super) fn pull(&mut self, rate: u32) -> Option<f32> {
        let clip = self.queue.front()?;
        let ratio = f64::from(clip.sample_rate) / f64::from(rate.max(1));
        if self.kernel.as_ref().is_none_or(|k| (k.ratio - ratio).abs() > 1e-9) {
            self.kernel = Some(Kernel::new(ratio));
        }
        let sample = self.kernel.as_ref()?.at(&clip.pcm, self.at);
        self.at += ratio;
        if self.at >= clip.pcm.len() as f64 {
            self.queue.pop_front();
            self.at = 0.0;
        }
        Some(sample.clamp(-1.0, 1.0))
    }
}
