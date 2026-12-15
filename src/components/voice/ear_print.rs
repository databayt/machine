//! A voice as numbers: the speaker model (`WeSpeaker` `ResNet34`, trained on `VoxCeleb`; Apache-2.0 code, CC BY 4.0 weights) turns
//! three seconds of speech into 256 numbers, and the cosine of two of those says how alike the voices are. It runs on the
//! CPU in `tract`, which is plain Rust, so one build serves both Mac processors and Windows. `ear_who.rs` runs it in the
//! background to score and learn the owner's voice (machine#242); what it could tell apart, and the thresholds, are in
//! machine#241.

use std::{path::PathBuf, sync::Arc};

use tract_onnx::prelude::*;

use super::fbank::{Fbank, MELS, frames};
use crate::voice::model;

pub const FILE: &str = "wespeaker-voxceleb-resnet34.onnx";
pub const URL: &str = "https://huggingface.co/csukuangfj/speaker-embedding-models/resolve/7829dca2f727a909e19d85983779c16db91a8f98/wespeaker_en_voxceleb_resnet34.onnx";
pub const SIZE: u64 = 26_534_404;
pub const SHA256: &str = "6928c40c3b5c695352998c261cb6f2250c4e52a991e324c0f63c2e10fe7c31f8";
/// The speech one print is made of: 3 s at 16 kHz. Shorter, and it does not tell Arabic speakers apart beside other talk.
pub const SAMPLES: usize = 48_000;

/// A voice, at length one: the cosine of two is their dot product.
#[derive(Debug, Clone, PartialEq)]
pub struct Print(Vec<f32>);

impl Print {
    /// How alike two voices are: about 0 for two people, towards 1 for one.
    #[must_use]
    pub fn like(&self, other: &Self) -> f32 {
        self.0.iter().zip(&other.0).map(|(a, b)| a * b).sum()
    }

    /// The 256 numbers.
    #[must_use]
    pub fn as_slice(&self) -> &[f32] {
        &self.0
    }
}

/// Whether the model file is on disk (its sha256 was checked when it was downloaded).
#[must_use]
pub fn ready() -> bool {
    std::fs::metadata(path()).is_ok_and(|m| m.len() == SIZE)
}

static FETCHING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Fetches the model in the background when it is missing; never waits, and one download at a time.
pub fn fetch_missing() {
    super::fetch::missing(ready(), super::fetch::Wanted { what: "speaker model", url: URL, size: SIZE, sha256: SHA256, path: path(), flight: &FETCHING });
}

type Plan = Arc<RunnableModel<TypedFact, Box<dyn TypedOp>>>;

pub struct Printer {
    plan: Plan,
    fbank: Fbank,
}

#[must_use]
pub fn path() -> PathBuf {
    model::models_dir().join(FILE)
}

impl Printer {
    /// Loads the model for pieces of exactly `SAMPLES` (a fixed length runs two to three times faster than any length).
    ///
    /// # Errors
    /// The file is missing or is not the model.
    pub fn load(path: &std::path::Path) -> TractResult<Self> {
        let shape = tvec!(1, frames(SAMPLES), MELS);
        let model = tract_onnx::onnx().model_for_path(path)?.with_input_fact(0, InferenceFact::dt_shape(f32::datum_type(), shape))?;
        Ok(Self { plan: model.into_optimized()?.into_runnable()?, fbank: Fbank::default() })
    }

    /// The print of the first `SAMPLES` of `pcm` (16 kHz); `None` when there are fewer, or the model fails.
    #[must_use]
    pub fn print(&self, pcm: &[f32]) -> Option<Print> {
        let feats = self.fbank.compute(pcm.get(..SAMPLES)?);
        let input = tract_ndarray::Array3::from_shape_vec((1, frames(SAMPLES), MELS), feats).ok()?.into_tensor();
        let out = self.plan.run(tvec!(input.into())).ok()?;
        let raw: Vec<f32> = out.first()?.to_plain_array_view::<f32>().ok()?.iter().copied().collect();
        let len = raw.iter().map(|v| v * v).sum::<f32>().sqrt();
        (len.is_finite() && len > 0.0).then(|| Print(raw.iter().map(|v| v / len).collect()))
    }
}

#[cfg(test)]
#[path = "ear_print_test.rs"]
mod tests;
