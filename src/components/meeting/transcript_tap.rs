//! The language of each decode: a `Final` event carries no language, so the transcriber is wrapped to remember it.

use std::sync::{Arc, Mutex, PoisonError};

use crate::voice::{
    VoiceError,
    engine::Tongue,
    session::{Job, Transcriber},
};

/// Passes every decode through and keeps the language the last final one reported.
pub(super) struct Tap {
    inner: Arc<dyn Transcriber>,
    last: Mutex<Option<String>>,
}

impl Tap {
    pub(super) fn new(inner: Arc<dyn Transcriber>) -> Self {
        Self {
            inner,
            last: Mutex::new(None),
        }
    }

    /// The language of the piece just decoded: a short lowercase code, or `None` when whisper gave none.
    pub(super) fn last(&self) -> Option<String> {
        let l = self
            .last
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()?;
        (matches!(l.len(), 2 | 3) && l.bytes().all(|b| b.is_ascii_lowercase())).then_some(l)
    }
}

impl Transcriber for Tap {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        let out = self.inner.transcribe(job)?;
        if !job.draft && !out.0.trim().is_empty() {
            *self.last.lock().unwrap_or_else(PoisonError::into_inner) = Some(out.1.clone());
        }
        Ok(out)
    }

    fn detect(&self, pcm: &[f32]) -> Option<Tongue> {
        self.inner.detect(pcm)
    }
}
