//! The 80-band log-mel features the turn judge was trained on (`turn_judge.rs`): Whisper's, over exactly 8 s. The sound is put
//! at the end of the 8 s with silence before it and brought to zero mean and unit variance; then 25 ms Hann windows every
//! 10 ms with the ends mirrored, a 400-point power spectrum, Slaney mel bands to 8 kHz, log10, floored 8 under the peak.
//! `ear_fbank.rs` is Kaldi's recipe for the speaker model and gives other numbers. Checked against `WhisperFeatureExtractor`
//! (`turn_judge.fixture.json`).

use std::sync::Arc;

use rustfft::{Fft, FftPlanner, num_complex::Complex};

pub const MELS: usize = 80;
pub const FRAMES: usize = 800;
/// The sound the features cover: 8 s at 16 kHz.
pub const SAMPLES: usize = FRAMES * HOP;
const HOP: usize = 160;
const WIN: usize = 400;
const HIGH_HZ: f64 = 8_000.0;

pub struct Mel {
    window: Vec<f32>,
    /// Per band: the spectrum's bins it covers, and their weights.
    bands: Vec<Vec<(usize, f32)>>,
    fft: Arc<dyn Fft<f32>>,
}

/// Slaney's mel scale: straight up to 1 kHz (mel 15), logarithmic above.
fn hz(mel: f64) -> f64 {
    if mel < 15.0 { mel * 200.0 / 3.0 } else { 1_000.0 * ((mel - 15.0) * 6.4_f64.ln() / 27.0).exp() }
}

fn mel(hz: f64) -> f64 {
    if hz < 1_000.0 { hz * 3.0 / 200.0 } else { 15.0 + (hz / 1_000.0).ln() * 27.0 / 6.4_f64.ln() }
}

impl Default for Mel {
    #[allow(clippy::cast_precision_loss, clippy::cast_possible_truncation)]
    fn default() -> Self {
        let window = (0..WIN).map(|n| (0.5 - 0.5 * (std::f64::consts::TAU * n as f64 / WIN as f64).cos()) as f32).collect();
        let edge = |b: usize| hz(mel(HIGH_HZ) * b as f64 / (MELS as f64 + 1.0));
        let bands = (0..MELS)
            .map(|b| {
                let (low, mid, high) = (edge(b), edge(b + 1), edge(b + 2));
                (0..=WIN / 2)
                    .filter_map(|k| {
                        let f = 2.0 * HIGH_HZ * k as f64 / WIN as f64;
                        let w = ((f - low) / (mid - low)).min((high - f) / (high - mid)) * 2.0 / (high - low);
                        (w > 0.0).then_some((k, w as f32))
                    })
                    .collect()
            })
            .collect();
        Self { window, bands, fft: FftPlanner::new().plan_fft_forward(WIN) }
    }
}

/// The last 8 s of `pcm` (16 kHz) with silence before a shorter one, at zero mean and unit variance.
#[allow(clippy::cast_precision_loss, clippy::cast_possible_truncation)]
fn level(pcm: &[f32]) -> Vec<f32> {
    let pcm = &pcm[pcm.len().saturating_sub(SAMPLES)..];
    let mean = pcm.iter().map(|v| f64::from(*v)).sum::<f64>() / SAMPLES as f64;
    let var = pcm.iter().map(|v| f64::from(*v).powi(2)).sum::<f64>() / SAMPLES as f64 - mean * mean;
    let scale = 1.0 / (var.max(0.0) + 1e-7).sqrt();
    std::iter::repeat_n(0.0, SAMPLES - pcm.len()).chain(pcm.iter().copied()).map(|v| ((f64::from(v) - mean) * scale) as f32).collect()
}

impl Mel {
    /// `MELS` rows of `FRAMES` values.
    #[must_use]
    pub fn compute(&self, pcm: &[f32]) -> Vec<f32> {
        let pcm = level(pcm);
        let mut out = vec![0.0_f32; MELS * FRAMES];
        let mut buf = vec![Complex::default(); WIN];
        let mut scratch = vec![Complex::default(); self.fft.get_inplace_scratch_len()];
        for frame in 0..FRAMES {
            for (i, (slot, w)) in buf.iter_mut().zip(&self.window).enumerate() {
                *slot = Complex::new(mirrored(&pcm, frame * HOP + i) * w, 0.0);
            }
            self.fft.process_with_scratch(&mut buf, &mut scratch);
            for (b, band) in self.bands.iter().enumerate() {
                let power: f32 = band.iter().map(|&(k, w)| buf[k].norm_sqr() * w).sum();
                out[b * FRAMES + frame] = power.max(1e-10).log10();
            }
        }
        let floor = out.iter().copied().fold(f32::MIN, f32::max) - 8.0;
        for v in &mut out {
            *v = (v.max(floor) + 4.0) / 4.0;
        }
        out
    }
}

/// Sample `i` of `pcm` with half a window mirrored on at each end.
fn mirrored(pcm: &[f32], i: usize) -> f32 {
    let (half, last) = (WIN / 2, pcm.len() - 1);
    let at = i.abs_diff(half);
    pcm[if at > last { 2 * last - at } else { at }]
}
