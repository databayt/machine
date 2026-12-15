//! The 80-band log-mel features the speaker model was trained on (`ear_print.rs`), as Kaldi and `WeSpeaker` compute them: 25 ms
//! Hamming windows every 10 ms, the mean of each window removed, pre-emphasis 0.97, a 512-point power spectrum, mel bands
//! from 20 Hz to 8 kHz, the natural log, then the mean of each band over the piece removed. Checked against torchaudio
//! (`ear_print.fixture.json`).

use std::sync::Arc;

use rustfft::{Fft, FftPlanner, num_complex::Complex};

pub const MELS: usize = 80;
const WIN: usize = 400;
const SHIFT: usize = 160;
const NFFT: usize = 512;
const LOW_HZ: f64 = 20.0;
const HIGH_HZ: f64 = 8_000.0;

/// The frames `samples` make (16 kHz).
#[must_use]
pub const fn frames(samples: usize) -> usize {
    if samples < WIN { 0 } else { 1 + (samples - WIN) / SHIFT }
}

pub struct Fbank {
    window: Vec<f32>,
    /// Per band: the spectrum's bins it covers, and their weights.
    bands: Vec<Vec<(usize, f32)>>,
    fft: Arc<dyn Fft<f32>>,
}

fn mel(hz: f64) -> f64 {
    1_127.0 * (hz / 700.0).ln_1p()
}

impl Default for Fbank {
    #[allow(clippy::cast_precision_loss, clippy::cast_possible_truncation)]
    fn default() -> Self {
        let window = (0..WIN).map(|n| (0.54 - 0.46 * (std::f64::consts::TAU * n as f64 / (WIN as f64 - 1.0)).cos()) as f32).collect();
        let step = (mel(HIGH_HZ) - mel(LOW_HZ)) / (MELS as f64 + 1.0);
        let edge = |b: usize| mel(LOW_HZ) + b as f64 * step;
        let bands = (0..MELS)
            .map(|b| {
                (0..NFFT / 2)
                    .filter_map(|k| {
                        let m = mel(2.0 * HIGH_HZ * k as f64 / NFFT as f64);
                        let w = ((m - edge(b)) / step).min((edge(b + 2) - m) / step);
                        (w > 0.0).then_some((k, w as f32))
                    })
                    .collect()
            })
            .collect();
        Self { window, bands, fft: FftPlanner::new().plan_fft_forward(NFFT) }
    }
}

impl Fbank {
    /// `pcm` at 16 kHz in -1..1: `frames(pcm.len())` rows of `MELS` values.
    #[must_use]
    #[allow(clippy::cast_precision_loss)]
    pub fn compute(&self, pcm: &[f32]) -> Vec<f32> {
        let rows = frames(pcm.len());
        let mut out = Vec::with_capacity(rows * MELS);
        for row in 0..rows {
            let spectrum = self.power(&pcm[row * SHIFT..row * SHIFT + WIN]);
            out.extend(self.bands.iter().map(|band| band.iter().map(|&(k, w)| spectrum[k] * w).sum::<f32>().max(f32::EPSILON).ln()));
        }
        for b in 0..MELS {
            let mean = out.iter().skip(b).step_by(MELS).sum::<f32>() / rows as f32;
            out.iter_mut().skip(b).step_by(MELS).for_each(|v| *v -= mean);
        }
        out
    }

    /// The power spectrum of one window of samples, on the 16-bit scale the model expects.
    #[allow(clippy::cast_precision_loss)]
    fn power(&self, samples: &[f32]) -> Vec<f32> {
        let mean = samples.iter().sum::<f32>() / WIN as f32;
        let at = |i: usize| (samples[i] - mean) * 32_768.0;
        let mut buf: Vec<Complex<f32>> = (0..WIN).map(|i| Complex::new((at(i) - 0.97 * at(i.saturating_sub(1))) * self.window[i], 0.0)).collect();
        buf.resize(NFFT, Complex::default());
        self.fft.process(&mut buf);
        buf[..NFFT / 2].iter().map(Complex::norm_sqr).collect()
    }
}
