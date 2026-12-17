//! What a decode is asked for and the seam it goes through: tests and the bench plug in a fake `Transcriber`.

use std::time::Duration;

use super::VoiceError;
use crate::voice::hotwords::PROMPT_MAX_CHARS;
use crate::voice::engine::Tongue;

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
    /// How old the audio that made this job was when the job was made: how far the listener was behind the live audio.
    pub behind: Duration,
}

/// Blocking speech-to-text, `(text, language)`.
pub trait Transcriber: Send + Sync + 'static {
    /// # Errors
    /// `PartialBusy` for a draft that cannot run now, else any decode failure.
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError>;

    /// Whisper's probability of Arabic and of English for `pcm`, without decoding it (a conversation's language check).
    /// `None` when it cannot say: the session reads that as "heard neither".
    fn detect(&self, _pcm: &[f32]) -> Option<Tongue> {
        None
    }
}

/// The prompt for a piece: the hotwords, then the tail of the text so far, within `PROMPT_MAX_CHARS`.
#[must_use]
pub fn compose_prompt(hot: &str, tail: &str) -> String {
    let room = PROMPT_MAX_CHARS.saturating_sub(hot.chars().count() + 1);
    let skip = tail.chars().count().saturating_sub(room);
    let tail: String = tail.chars().skip(skip).collect();
    let tail = tail.trim();
    match (hot.is_empty(), tail.is_empty()) {
        (_, true) => hot.to_owned(),
        (true, false) => tail.to_owned(),
        (false, false) => format!("{hot} {tail}"),
    }
}
