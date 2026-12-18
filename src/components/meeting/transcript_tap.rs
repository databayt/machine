//! The language of each decode and when its speech began: a `Final` event carries neither, so the transcriber is wrapped
//! to remember them.

use std::{
    sync::{Arc, Mutex, PoisonError},
    time::{Duration, Instant},
};

use crate::voice::{
    VoiceError,
    engine::Tongue,
    session::{Job, Transcriber},
};

/// The sample rate of a job's audio.
const RATE: f32 = 16_000.0;

/// When the speech of `job` began, for a decode that starts at `now`: its audio was already `behind` old, and is as long
/// as its samples. While the model loads, pieces wait: without this they would all carry the moment it was ready.
fn began(job: &Job, now: Instant) -> Instant {
    #[allow(clippy::cast_precision_loss)] // a piece is seconds long
    let spoken = Duration::from_secs_f32(job.pcm.len() as f32 / RATE);
    now.checked_sub(job.behind + spoken).unwrap_or(now)
}

/// Passes every decode through and keeps what the last final one reported.
pub(super) struct Tap {
    inner: Arc<dyn Transcriber>,
    last: Mutex<Option<String>>,
    began: Mutex<Option<Instant>>,
}

impl Tap {
    pub(super) fn new(inner: Arc<dyn Transcriber>) -> Self {
        Self {
            inner,
            last: Mutex::new(None),
            began: Mutex::new(None),
        }
    }

    /// When the speech of the piece just decoded began.
    pub(super) fn began(&self) -> Option<Instant> {
        *self.began.lock().unwrap_or_else(PoisonError::into_inner)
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
        let began = began(job, Instant::now());
        let out = self.inner.transcribe(job)?;
        if !job.draft && !out.0.trim().is_empty() {
            *self.last.lock().unwrap_or_else(PoisonError::into_inner) = Some(out.1.clone());
            *self.began.lock().unwrap_or_else(PoisonError::into_inner) = Some(began);
        }
        Ok(out)
    }

    fn detect(&self, pcm: &[f32]) -> Option<Tongue> {
        self.inner.detect(pcm)
    }
}

#[cfg(test)]
#[path = "transcript_tap_test.rs"]
mod tests;
