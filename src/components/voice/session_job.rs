//! What a decode is asked for and the seam it goes through: tests and the bench plug in a fake `Transcriber`.

use super::VoiceError;

/// What one decode is asked for.
#[derive(Debug, Clone)]
pub struct Job {
    /// 16 kHz mono.
    pub pcm: Vec<f32>,
    /// Interim (draft model, may be refused when busy) or final.
    pub draft: bool,
    /// Forced language; `None` lets the model listen.
    pub lang: Option<String>,
    /// Detect the language (the first long piece): the answer's language is what the session locks.
    pub detect: bool,
    pub prompt: String,
    /// A final decode of a piece that is still open, started early in its closing pause (`Some` holds the detector's
    /// `loud()` count when it was taken). It is not a piece of its own: the real final job follows with the same audio
    /// (and may be answered from this result), or with other audio when speech resumed.
    pub early: Option<u64>,
}

/// Blocking speech-to-text, `(text, language)`.
pub trait Transcriber: Send + Sync + 'static {
    /// # Errors
    /// `PartialBusy` for a draft that cannot run now, else any decode failure.
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError>;
}
