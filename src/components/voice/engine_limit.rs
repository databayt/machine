//! What one single-pass decode may cost: how many times whisper retries a doubtful segment, whether a segment's length is
//! capped by the audio's length, and whether the context uses flash attention. Only the single-pass road (`partial`: a
//! conversation's pieces and the drafts) takes the retry step and the token cap; the dictation road, `probe` and `detect`
//! keep whisper's own defaults. Flash attention belongs to the context, so it reaches every road that loads one.
//! The default is one retry and the token cap (databayt/machine#248: on real-time replays of overlapping Arabic and English it
//! kept the worst wait under 1 s in three rounds, against 1.0 to 6.4 s with whisper's six tries, and it changed no word on
//! the clean clips). Flash attention stays off: it cost `base` one or two Arabic words. The eval's hidden flags change them
//! through [`set`] and [`set_flash`]; the app never does.

use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};

/// Whisper's own retry step (`set_temperature_inc`): it tries 0.0, then 0.2 more each time up to 1.0, six tries.
pub(crate) const WHISPER_STEP: f32 = 0.2;
/// Tokens a second of speech may need, Arabic being the fastest.
const TOKENS_PER_SEC: usize = 12;
/// Room for a short word or a hotword the audio's length does not predict.
const TOKENS_SLACK: usize = 16;
/// Whisper's own ceiling on a segment.
const TOKENS_MAX: usize = 224;

/// How a single-pass decode is limited.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Limit {
    /// The temperature step between tries: 0.2 is six tries, 1.0 is one retry, 0.0 none.
    pub retry_step: f32,
    /// Cap a segment's tokens by the audio's length ([`max_tokens`]).
    pub tokens: bool,
}

impl Limit {
    /// Whisper's own behaviour, before machine#248.
    pub const WHISPER: Self = Self { retry_step: WHISPER_STEP, tokens: false };
    /// What a single-pass decode takes unless the eval says otherwise.
    pub const DEFAULT: Self = Self { retry_step: 1.0, tokens: true };
}

static STEP: AtomicU32 = AtomicU32::new(Limit::DEFAULT.retry_step.to_bits());
static TOKENS: AtomicBool = AtomicBool::new(Limit::DEFAULT.tokens);
static FLASH: AtomicBool = AtomicBool::new(false);

/// The limit a single-pass decode takes now.
#[must_use]
#[cfg_attr(not(feature = "voice"), allow(dead_code))]
pub(crate) fn current() -> Limit {
    Limit { retry_step: f32::from_bits(STEP.load(Ordering::Relaxed)), tokens: TOKENS.load(Ordering::Relaxed) }
}

/// Sets the limit for decodes from now on. Eval only: the app never calls it.
pub fn set(limit: Limit) {
    STEP.store(limit.retry_step.to_bits(), Ordering::Relaxed);
    TOKENS.store(limit.tokens, Ordering::Relaxed);
}

/// Whether a context made now uses flash attention.
#[must_use]
#[cfg_attr(not(feature = "voice"), allow(dead_code))]
pub(super) fn flash_on() -> bool {
    FLASH.load(Ordering::Relaxed)
}

/// Turns flash attention on or off for contexts made from now on, and drops the loaded ones. Eval only.
pub fn set_flash(on: bool) {
    FLASH.store(on, Ordering::Relaxed);
    super::evict_all();
}

/// A segment's token cap for `samples` samples of 16 kHz audio: 12 tokens a second (rounded up) and 16 over, at most 224.
#[must_use]
pub fn max_tokens(samples: usize) -> usize {
    (samples.div_ceil(16_000) * TOKENS_PER_SEC + TOKENS_SLACK).min(TOKENS_MAX)
}

/// The words the eval's header says: which arm this run is.
#[must_use]
pub fn label() -> String {
    let l = current();
    format!("retry {} · token cap {} · flash {}", l.retry_step, if l.tokens { "on" } else { "off" }, if flash_on() { "on" } else { "off" })
}

/// Puts `limit` on a decode of `samples` samples.
#[cfg(feature = "voice")]
pub(super) fn apply(params: &mut whisper_rs::FullParams, limit: Limit, samples: usize) {
    params.set_temperature_inc(limit.retry_step);
    if limit.tokens {
        params.set_max_tokens(i32::try_from(max_tokens(samples)).unwrap_or(0));
    }
}

#[cfg(test)]
#[path = "engine_limit_test.rs"]
mod tests;
