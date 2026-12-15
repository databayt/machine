//! Which 3 s of a piece to print. The piece carries no speech marks here, so the stand-in for "the most speech" is the
//! window with the most loud frames (loud: well above the quietest tenth of the piece), then the most energy.

use super::super::session::vad::FRAME;

/// The `len` samples of `pcm` (a whole number of frames) with the most speech, or `None` when there are fewer.
#[must_use]
pub fn loudest(pcm: &[f32], len: usize) -> Option<&[f32]> {
    let want = (len / FRAME).max(1);
    #[allow(clippy::cast_precision_loss)]
    let rms: Vec<f32> = pcm.chunks_exact(FRAME).map(|f| (f.iter().map(|s| s * s).sum::<f32>() / FRAME as f32).sqrt()).collect();
    if pcm.len() < len || rms.len() < want {
        return None;
    }
    let mut sorted = rms.clone();
    sorted.sort_by(f32::total_cmp);
    let floor = sorted.get(sorted.len() / 10).copied().unwrap_or(0.0);
    let bar = (floor * 3.0).max(0.004);
    let (mut best, mut at) = ((0usize, f32::MIN), 0usize);
    for (start, win) in rms.windows(want).enumerate() {
        let loud = win.iter().filter(|r| **r > bar).count();
        let energy: f32 = win.iter().sum();
        if loud > best.0 || (loud == best.0 && energy > best.1) {
            (best, at) = ((loud, energy), start);
        }
    }
    pcm.get(at * FRAME..at * FRAME + len)
}

#[cfg(test)]
#[path = "ear_pick_test.rs"]
mod tests;
