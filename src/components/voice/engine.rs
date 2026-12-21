//! The speech-to-text engines behind one trait: `WhisperLocal` (whisper.cpp on this computer,
//! the default) and `VibeVoiceRemote` (a GPU machine in kun's compute pool, for long clips).
//! The choice is `voice.engine`: `auto` | `whisper` | `vibevoice`, kept in
//! `~/.kun/machine/voice.json` (`KUN_VOICE_ENGINE` overrides). Any `VibeVoice` failure falls
//! back to whisper with one log line.

use std::{
    future::Future,
    path::{Path, PathBuf},
    time::Instant,
};

use super::{Transcript, VoiceError};

#[path = "engine_config.rs"]
mod config;
#[path = "engine_detect.rs"]
mod detect;
#[path = "engine_limit.rs"]
mod limit;
#[path = "engine_remote.rs"]
mod remote;

pub use config::{AudioSetting, EngineSetting, VoiceConfig, load_config, load_config_in, save_engine, wants_vibevoice};
pub use detect::{Tongue, detect_blocking, set_gpu};
pub use limit::{Limit, label as limit_label, max_tokens, set as set_limit, set_flash};
pub use remote::{VibeVoiceRemote, encode_wav, job_params, parse_output};

/// Clips up to this long stay on whisper under `auto`.
pub const LONG_CLIP_SECS: usize = 300;
/// The pool job kind a GPU worker answers (see `VIBEVOICE.md`).
pub const JOB_KIND: &str = "stt.vibevoice";

/// One way to turn 16 kHz mono samples into text.
pub trait SttEngine: Send + Sync {
    fn transcribe<'a>(
        &'a self,
        pcm16k: &'a [f32],
        lang: Option<&'a str>,
        hotwords: &'a [String],
    ) -> impl Future<Output = Result<Transcript, VoiceError>> + Send + 'a;
}
/// Runs `first`; on any error logs one line and runs `fallback`.
///
/// # Errors
/// The fallback's error.
pub async fn with_fallback<A: SttEngine, B: SttEngine>(
    first: Option<&A>,
    fallback: &B,
    pcm: &[f32],
    lang: Option<&str>,
    hotwords: &[String],
) -> Result<Transcript, VoiceError> {
    if let Some(first) = first {
        match first.transcribe(pcm, lang, hotwords).await {
            Ok(t) => return Ok(t),
            Err(e) => tracing::warn!("vibevoice failed, using whisper: {e}"),
        }
    }
    fallback.transcribe(pcm, lang, hotwords).await
}

// ───────────────────────── whisper (local) ─────────────────────────

/// whisper.cpp on this computer, with the model at `path`.
pub struct WhisperLocal {
    pub path: PathBuf,
    /// A live-draft pass: one greedy run in the page's language, no second language-fixing run.
    pub partial: bool,
}

impl SttEngine for WhisperLocal {
    fn transcribe<'a>(
        &'a self,
        pcm16k: &'a [f32],
        lang: Option<&'a str>,
        hotwords: &'a [String],
    ) -> impl Future<Output = Result<Transcript, VoiceError>> + Send + 'a {
        let path = self.path.clone();
        let pcm = pcm16k.to_vec();
        let hint = lang.map(str::to_owned);
        let partial = self.partial;
        let prompt = super::hotwords::build_prompt(hotwords);
        async move {
            let started = Instant::now();
            let (text, language) =
                tokio::task::spawn_blocking(move || whisper::transcribe(&path, &pcm, hint.as_deref(), &prompt, partial))
                    .await
                    .map_err(|e| VoiceError::Whisper(e.to_string()))??;
            Ok(Transcript { text, language, millis: u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX), early: false })
        }
    }
}

/// What one decode heard: the cleaned text, the language it ran in, and how sure the decoder was
/// (the mean probability of its text tokens, 0.0 when it had none).
#[derive(Debug, Clone, PartialEq)]
pub struct Heard {
    pub text: String,
    pub lang: String,
    pub conf: f32,
}

#[cfg_attr(not(feature = "voice"), allow(dead_code))]
impl Heard {
    fn pair(self) -> (String, String) {
        (self.text, self.lang)
    }
}

#[cfg(feature = "voice")]
mod whisper {
    use std::{
        path::{Path, PathBuf},
        sync::{Arc, Mutex},
    };

    use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

    use super::{
        super::{VoiceError, clean_transcript, needs_rerun},
        Heard, Limit,
    };

    /// The loaded contexts, least recently used first: two slots, so a draft model and a final model
    /// stay loaded together and stop reloading each other.
    static CTX: Mutex<Vec<(PathBuf, Arc<WhisperContext>)>> = Mutex::new(Vec::new());
    const SLOTS: usize = 2;

    pub(super) fn context(path: &Path) -> Result<Arc<WhisperContext>, VoiceError> {
        let mut guard = CTX.lock().map_err(|_| VoiceError::Whisper("lock poisoned".into()))?;
        if let Some(i) = guard.iter().position(|(p, _)| p == path) {
            let hit = guard.remove(i);
            let ctx = Arc::clone(&hit.1);
            guard.push(hit);
            return Ok(ctx);
        }
        let name = path.to_str().ok_or(VoiceError::Invalid("model path"))?;
        super::super::ear::silero::quiet();
        let mut params = WhisperContextParameters::default();
        params.use_gpu(super::detect::gpu_on());
        params.flash_attn(super::limit::flash_on());
        let ctx = WhisperContext::new_with_params(name, params)
            .map_err(|e| VoiceError::Whisper(e.to_string()))?;
        let ctx = Arc::new(ctx);
        if guard.len() >= SLOTS {
            guard.remove(0);
        }
        guard.push((path.to_path_buf(), Arc::clone(&ctx)));
        Ok(ctx)
    }

    /// Loads the model into a slot now, so the first pass does not pay for it.
    pub(super) fn warm(path: &Path) -> Result<(), VoiceError> {
        context(path).map(|_| ())
    }

    /// Drops every loaded model (the bench measures a cold load).
    pub(super) fn evict_all() {
        if let Ok(mut g) = CTX.lock() {
            g.clear();
        }
    }

    /// One pass. `limit` is the single-pass road's retry step and token cap; `None` keeps whisper's own defaults.
    fn run(ctx: &WhisperContext, pcm: &[f32], language: Option<&str>, prompt: &str, limit: Option<Limit>) -> Result<Heard, VoiceError> {
        let mut state = ctx.create_state().map_err(|e| VoiceError::Whisper(e.to_string()))?;
        let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
        let threads = std::thread::available_parallelism().map_or(4, std::num::NonZero::get).min(8);
        params.set_n_threads(i32::try_from(threads).unwrap_or(4));
        params.set_language(language);
        params.set_translate(false);
        params.set_no_context(true);
        if !prompt.is_empty() {
            params.set_initial_prompt(prompt);
        }
        params.set_print_progress(false);
        params.set_print_realtime(false);
        params.set_print_special(false);
        params.set_print_timestamps(false);
        params.set_suppress_blank(true);
        params.set_suppress_nst(true);
        if let Some(limit) = limit {
            super::limit::apply(&mut params, limit, pcm.len());
        }
        state.full(params, pcm).map_err(|e| VoiceError::Whisper(e.to_string()))?;
        let eot = ctx.token_eot();
        let (mut text, mut sum, mut n) = (String::new(), 0.0_f32, 0_u32);
        for i in 0..state.full_n_segments() {
            if let Some(seg) = state.get_segment(i) {
                text.push_str(&seg.to_str_lossy().map_err(|e| VoiceError::Whisper(e.to_string()))?);
                // Text tokens only: ids at or above the end-of-text id are special or timestamp tokens.
                for t in (0..seg.n_tokens()).filter_map(|j| seg.get_token(j)).filter(|t| t.token_id() < eot) {
                    sum += t.token_probability();
                    n += 1;
                }
            }
        }
        let lang = whisper_rs::get_lang_str(state.full_lang_id_from_state()).unwrap_or("auto").to_string();
        let conf = if n == 0 { 0.0 } else { sum / f32::from(u16::try_from(n).unwrap_or(u16::MAX)) };
        Ok(Heard { text: clean_transcript(&text), lang, conf })
    }

    /// One pass, no re-run: forced to `lang` when given, else detected.
    pub(super) fn probe(path: &Path, pcm: &[f32], lang: Option<&str>, prompt: &str) -> Result<Heard, VoiceError> {
        let ctx = context(path)?;
        run(&ctx, pcm, lang, prompt, None)
    }

    /// Blocking: transcribe `pcm` (16 kHz mono). With a hint, a wrong-language detection is re-run forced.
    pub(super) fn transcribe(path: &Path, pcm: &[f32], hint: Option<&str>, prompt: &str, partial: bool) -> Result<(String, String), VoiceError> {
        let ctx = context(path)?;
        if partial {
            // A draft: forced to the page's language when it has one, and never run twice.
            return run(&ctx, pcm, hint, prompt, Some(super::limit::current())).map(Heard::pair);
        }
        let first = run(&ctx, pcm, None, prompt, None)?;
        if needs_rerun(&first.lang, hint) {
            return run(&ctx, pcm, hint, prompt, None).map(Heard::pair);
        }
        Ok(first.pair())
    }
}

#[cfg(not(feature = "voice"))]
mod whisper {
    use std::path::Path;

    use super::{super::VoiceError, Heard};

    pub(super) fn transcribe(_: &Path, _: &[f32], _: Option<&str>, _: &str, _: bool) -> Result<(String, String), VoiceError> {
        Err(VoiceError::NotBuilt)
    }

    pub(super) fn probe(_: &Path, _: &[f32], _: Option<&str>, _: &str) -> Result<Heard, VoiceError> {
        Err(VoiceError::NotBuilt)
    }

    pub(super) fn warm(_: &Path) -> Result<(), VoiceError> {
        Err(VoiceError::NotBuilt)
    }

    pub(super) fn evict_all() {}
}

/// Blocking: one whisper pass over 16 kHz mono `pcm`, returning `(text, language)`. `partial` is one
/// greedy run forced to `lang` (a draft, or a session's locked language); otherwise the language is
/// detected and re-run when it is wrong for the page's hint. The session and the bench call this.
///
/// # Errors
/// `NotBuilt`, a model that will not load, or a failed pass.
pub fn run_blocking(path: &Path, pcm: &[f32], lang: Option<&str>, prompt: &str, partial: bool) -> Result<(String, String), VoiceError> {
    whisper::transcribe(path, pcm, lang, prompt, partial)
}

/// Blocking: ONE whisper pass over 16 kHz mono `pcm`, with the decoder's confidence. `lang: Some(code)` forces that
/// language; `None` detects it and reports what it found. No re-run: the eval measures what a single pass does.
///
/// # Errors
/// `NotBuilt`, a model that will not load, or a failed pass.
pub fn probe_blocking(path: &Path, pcm: &[f32], lang: Option<&str>, prompt: &str) -> Result<Heard, VoiceError> {
    whisper::probe(path, pcm, lang, prompt)
}

/// Loads the model at `path` into a context slot.
///
/// # Errors
/// `NotBuilt`, or a model that will not load.
pub fn warm(path: &Path) -> Result<(), VoiceError> {
    whisper::warm(path)
}

/// Drops every loaded context (for the bench's cold-load number).
pub fn evict_all() {
    whisper::evict_all();
}

// ───────────────────────── vibevoice (pool) ─────────────────────────

#[cfg(test)]
#[path = "engine_test.rs"]
mod tests;
