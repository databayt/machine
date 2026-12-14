//! A detect-only language pass, and the switch that keeps the model off the GPU (the eval's `--cpu`).
//! The app never calls `set_gpu`. Only numbers come out of here, never words.

use std::{
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};

use super::super::VoiceError;

/// Under this much probability for Arabic and English together, the audio was neither.
const MIN_HEARD: f32 = 0.05;

static GPU: AtomicBool = AtomicBool::new(true);

/// Whether a context made now may use the GPU.
#[cfg_attr(not(feature = "voice"), allow(dead_code))]
pub(super) fn gpu_on() -> bool {
    GPU.load(Ordering::Relaxed)
}

/// Turns the GPU on or off for contexts made from now on, and drops the loaded ones. Eval only: the app never calls it.
pub fn set_gpu(on: bool) {
    GPU.store(on, Ordering::Relaxed);
    super::evict_all();
}

/// Whisper's own probability of Arabic and of English for some audio (of all its languages, so they need not sum to 1).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Tongue {
    pub ar: f32,
    pub en: f32,
}

impl Tongue {
    /// `lang`'s part of `ar + en`; `None` when the audio was neither (the two add up to under 0.05) or `lang` is not
    /// `ar` or `en`.
    #[must_use]
    pub fn share(&self, lang: &str) -> Option<f32> {
        let both = self.ar + self.en;
        if both < MIN_HEARD {
            return None;
        }
        match lang {
            "ar" => Some(self.ar / both),
            "en" => Some(self.en / both),
            _ => None,
        }
    }
}

/// Blocking: one mel, one encoder pass and one decoder step over 16 kHz mono `pcm`, no text.
///
/// # Errors
/// `NotBuilt`, a model that will not load, or a failed pass.
pub fn detect_blocking(path: &Path, pcm: &[f32]) -> Result<Tongue, VoiceError> {
    imp::detect(path, pcm)
}

#[cfg(feature = "voice")]
mod imp {
    use std::path::Path;

    use super::{Tongue, VoiceError};

    pub(super) fn detect(path: &Path, pcm: &[f32]) -> Result<Tongue, VoiceError> {
        let fail = |e: whisper_rs::WhisperError| VoiceError::Whisper(e.to_string());
        let ctx = super::super::whisper::context(path)?;
        let mut state = ctx.create_state().map_err(fail)?;
        // The same thread count as a decode.
        let threads = std::thread::available_parallelism().map_or(4, std::num::NonZero::get).min(8);
        state.pcm_to_mel(pcm, threads).map_err(fail)?;
        let (_, probs) = state.lang_detect(0, threads).map_err(fail)?;
        let at = |code: &str| whisper_rs::get_lang_id(code).and_then(|i| usize::try_from(i).ok()).and_then(|i| probs.get(i).copied()).unwrap_or(0.0);
        Ok(Tongue { ar: at("ar"), en: at("en") })
    }
}

#[cfg(not(feature = "voice"))]
mod imp {
    use std::path::Path;

    use super::{Tongue, VoiceError};

    pub(super) fn detect(_: &Path, _: &[f32]) -> Result<Tongue, VoiceError> {
        Err(VoiceError::NotBuilt)
    }
}
