//! A clip recorded in Rust, to text: for the talk key (`dive`), which works while Kun's page is hidden. Always on this
//! computer: what somebody asks of their own screen has no chat that says who may hear it.

use super::{
    audio,
    engine::{self, SttEngine as _},
    flight::FLIGHT,
    hotwords,
    model::{self, Model},
    queries::kun_home,
    types::{Transcript, VoiceError},
};

/// The same choice as the chat's: `small` when it is there, else `base`.
fn best() -> Option<(std::path::PathBuf, Model)> {
    [Model::Small, Model::Base].into_iter().map(|m| (model::model_path(m), m)).find(|(p, m)| model::is_ready(p, *m))
}

/// Mono samples at `rate` Hz to text.
///
/// # Errors
/// Too short, silent, no model on disk, or the engine's own.
pub async fn hear(samples: &[f32], rate: u32) -> Result<Transcript, VoiceError> {
    if !cfg!(feature = "voice") {
        return Err(VoiceError::NotBuilt);
    }
    let bytes: Vec<u8> = samples.iter().flat_map(|s| s.to_le_bytes()).collect();
    let pcm = audio::prepare(&bytes, rate)?;
    let (path, _) = best().ok_or(VoiceError::NoModel)?;
    let _busy = crate::health::busy();
    let _pass = FLIGHT.final_pass();
    let vocab = kun_home().map(|d| hotwords::load_vocab(&d)).unwrap_or_default();
    let words = hotwords::hotword_list_in(&vocab, &hotwords::Scope::default());
    engine::WhisperLocal { path, partial: false }.transcribe(&pcm, None, &words).await
}

/// Loads the model behind the caller, so it is ready when the person stops talking.
pub fn warm() {
    if let Some((path, _)) = best() {
        std::thread::spawn(move || {
            if let Err(e) = engine::warm(&path) {
                tracing::warn!("voice warm-up: {e}");
            }
        });
    }
}
