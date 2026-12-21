//! Whether the person has finished, by how it sounded and not only by how long it is quiet (machine#299). Smart Turn v3.2
//! (pipecat-ai, BSD-2-Clause: `machine/licenses/smart-turn/`) hears the last 8 s of the piece and says how likely it is a
//! finished turn; 23 languages, Arabic among them. It runs on the CPU in `tract`, like the speaker model.
//!
//! The 32 MB file, not the 8 MB one: `tract` runs the small, quantized one but gives wrong answers for it.

use std::sync::Arc;

/// Says how likely a piece of speech (16 kHz) is a finished turn, 0 to 1; `None` when it cannot say.
pub trait TurnJudge: Send + Sync + 'static {
    fn finished(&self, pcm: &[f32]) -> Option<f32>;
}

pub type Judge = Arc<dyn TurnJudge>;

#[cfg(feature = "voice")]
#[path = "turn_mel.rs"]
pub mod mel;
#[cfg(feature = "voice")]
#[path = "turn_smart.rs"]
mod smart;

/// The app's judge. The model loads in the background, and downloads first when it is missing: until then it says
/// nothing, and no turn waits for it. `None` in a build without the `voice` feature.
#[must_use]
pub fn app() -> Option<Judge> {
    #[cfg(feature = "voice")]
    return Some(smart::app());
    #[cfg(not(feature = "voice"))]
    None
}
