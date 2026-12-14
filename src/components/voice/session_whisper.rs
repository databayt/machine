//! The real decoder behind a session: whisper.cpp through [`engine::run_blocking`], with the
//! draft model for interims and the final model for pieces. Interims take a `flight` slot that a
//! running final can refuse; finals are never refused.

use std::path::PathBuf;

use super::{Job, Transcriber};
use crate::voice::{VoiceError, audio::pad_for_whisper, engine, flight::FLIGHT};

pub struct WhisperTranscriber {
    pub final_model: PathBuf,
    /// `None` when no draft model is on disk: no interims.
    pub draft_model: Option<PathBuf>,
}

impl Transcriber for WhisperTranscriber {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        let (path, _pass) = if job.draft {
            let path = self.draft_model.as_ref().ok_or(VoiceError::PartialBusy)?;
            (path, FLIGHT.partial()?)
        } else {
            (&self.final_model, FLIGHT.final_pass())
        };
        let _busy = crate::health::busy();
        let pcm = pad_for_whisper(job.pcm.clone());
        engine::run_blocking(path, &pcm, job.lang.as_deref(), &job.prompt, job.draft || !job.detect)
    }

    /// On the final model, padded like a decode. A failure is "heard neither".
    fn detect(&self, pcm: &[f32]) -> Option<engine::Tongue> {
        let _pass = FLIGHT.final_pass();
        let _busy = crate::health::busy();
        engine::detect_blocking(&self.final_model, &pad_for_whisper(pcm.to_vec()))
            .inspect_err(|e| tracing::debug!("voice language check: {e}"))
            .ok()
    }
}
