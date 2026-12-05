//! The speech-to-text engines behind one trait: `WhisperLocal` (whisper.cpp on this computer,
//! the default) and `VibeVoiceRemote` (a GPU machine in kun's compute pool, for long clips).
//! The choice is `voice.engine`: `auto` | `whisper` | `vibevoice`, kept in
//! `~/.kun/machine/voice.json` (`KUN_VOICE_ENGINE` overrides). Any `VibeVoice` failure falls
//! back to whisper with one log line.

use std::{
    future::Future,
    path::{Path, PathBuf},
    sync::Arc,
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::{Transcript, VoiceError, audio::WHISPER_HZ};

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

/// `voice.engine`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EngineSetting {
    #[default]
    Auto,
    Whisper,
    Vibevoice,
}

impl EngineSetting {
    #[must_use]
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_lowercase().as_str() {
            "auto" => Some(Self::Auto),
            "whisper" => Some(Self::Whisper),
            "vibevoice" => Some(Self::Vibevoice),
            _ => None,
        }
    }
}

/// `~/.kun/machine/voice.json`. `remote` says a `VibeVoice` worker exists in the pool, so `auto`
/// may use it; off by default.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct VoiceConfig {
    pub engine: EngineSetting,
    pub remote: bool,
}

fn machine_dir() -> Option<PathBuf> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Some(PathBuf::from(p).join("machine")),
        _ => dirs::home_dir().map(|h| h.join(".kun/machine")),
    }
}

/// Reads the config in `dir`; a missing or damaged file is the default.
#[must_use]
pub fn load_config_in(dir: &Path) -> VoiceConfig {
    std::fs::read_to_string(dir.join("voice.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

#[must_use]
pub fn load_config() -> VoiceConfig {
    let mut cfg = machine_dir().map(|d| load_config_in(&d)).unwrap_or_default();
    if let Some(e) = std::env::var("KUN_VOICE_ENGINE").ok().and_then(|v| EngineSetting::parse(&v)) {
        cfg.engine = e;
    }
    cfg
}

/// Saves the engine choice, keeping the other keys.
///
/// # Errors
/// When the folder or file cannot be written.
pub fn save_engine(engine: EngineSetting) -> Result<(), VoiceError> {
    let dir = machine_dir().ok_or(VoiceError::Invalid("no home folder"))?;
    let mut cfg = load_config_in(&dir);
    cfg.engine = engine;
    std::fs::create_dir_all(&dir).map_err(|e| VoiceError::Model(e.to_string()))?;
    let body = serde_json::to_string_pretty(&cfg).map_err(|e| VoiceError::Model(e.to_string()))?;
    std::fs::write(dir.join("voice.json"), body).map_err(|e| VoiceError::Model(e.to_string()))
}

/// Which engine runs first for a clip of `samples` at 16 kHz.
#[must_use]
pub fn wants_vibevoice(cfg: VoiceConfig, samples: usize) -> bool {
    match cfg.engine {
        EngineSetting::Whisper => false,
        EngineSetting::Vibevoice => true,
        EngineSetting::Auto => cfg.remote && samples > LONG_CLIP_SECS * WHISPER_HZ as usize,
    }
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
            Ok(Transcript { text, language, millis: u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX) })
        }
    }
}

#[cfg(feature = "voice")]
mod whisper {
    use std::{
        path::{Path, PathBuf},
        sync::{Arc, Mutex},
    };

    use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

    use super::super::{VoiceError, clean_transcript, needs_rerun};

    /// The loaded context and the file it came from, so switching models reloads.
    static CTX: Mutex<Option<(PathBuf, Arc<WhisperContext>)>> = Mutex::new(None);

    fn context(path: &Path) -> Result<Arc<WhisperContext>, VoiceError> {
        let mut guard = CTX.lock().map_err(|_| VoiceError::Whisper("lock poisoned".into()))?;
        if let Some((loaded, c)) = guard.as_ref()
            && loaded == path
        {
            return Ok(Arc::clone(c));
        }
        let name = path.to_str().ok_or(VoiceError::Invalid("model path"))?;
        let ctx = WhisperContext::new_with_params(name, WhisperContextParameters::default())
            .map_err(|e| VoiceError::Whisper(e.to_string()))?;
        let ctx = Arc::new(ctx);
        *guard = Some((path.to_path_buf(), Arc::clone(&ctx)));
        Ok(ctx)
    }

    fn run(ctx: &WhisperContext, pcm: &[f32], language: Option<&str>, prompt: &str) -> Result<(String, String), VoiceError> {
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
        state.full(params, pcm).map_err(|e| VoiceError::Whisper(e.to_string()))?;
        let mut text = String::new();
        for i in 0..state.full_n_segments() {
            if let Some(seg) = state.get_segment(i) {
                text.push_str(&seg.to_str_lossy().map_err(|e| VoiceError::Whisper(e.to_string()))?);
            }
        }
        let lang = whisper_rs::get_lang_str(state.full_lang_id_from_state()).unwrap_or("auto").to_string();
        Ok((clean_transcript(&text), lang))
    }

    /// Blocking: transcribe `pcm` (16 kHz mono). With a hint, a wrong-language detection is re-run forced.
    pub(super) fn transcribe(path: &Path, pcm: &[f32], hint: Option<&str>, prompt: &str, partial: bool) -> Result<(String, String), VoiceError> {
        let ctx = context(path)?;
        if partial {
            // A draft: forced to the page's language when it has one, and never run twice.
            return run(&ctx, pcm, hint, prompt);
        }
        let (text, lang) = run(&ctx, pcm, None, prompt)?;
        if needs_rerun(&lang, hint) {
            return run(&ctx, pcm, hint, prompt);
        }
        Ok((text, lang))
    }
}

#[cfg(not(feature = "voice"))]
mod whisper {
    use std::path::Path;

    use super::super::VoiceError;

    pub(super) fn transcribe(_: &Path, _: &[f32], _: Option<&str>, _: &str, _: bool) -> Result<(String, String), VoiceError> {
        Err(VoiceError::NotBuilt)
    }
}

// ───────────────────────── vibevoice (pool) ─────────────────────────

/// 16-bit mono PCM WAV of 16 kHz samples.
#[must_use]
pub fn encode_wav(pcm: &[f32]) -> Vec<u8> {
    let data_len = u32::try_from(pcm.len().saturating_mul(2)).unwrap_or(u32::MAX - 36);
    let mut out = Vec::with_capacity(44 + pcm.len() * 2);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_len).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&1u16.to_le_bytes()); // mono
    out.extend_from_slice(&WHISPER_HZ.to_le_bytes());
    out.extend_from_slice(&(WHISPER_HZ * 2).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_len.to_le_bytes());
    for s in pcm {
        #[allow(clippy::cast_possible_truncation)]
        let v = (s.clamp(-1.0, 1.0) * f32::from(i16::MAX)) as i16;
        out.extend_from_slice(&v.to_le_bytes());
    }
    out
}

/// The job parameters the worker reads.
#[must_use]
pub fn job_params(lang: Option<&str>, hotwords: &[String]) -> Value {
    json!({ "lang": lang, "hotwords": hotwords.iter().take(super::hotwords::MAX_WORDS).collect::<Vec<_>>() })
}

/// Reads the worker's output: `{ "segments": [{ "start_time", "end_time", "speaker_id", "text" }] }`
/// or `{ "text" }`. Segment texts are joined in order.
///
/// # Errors
/// When the output has neither shape or no words.
pub fn parse_output(raw: &str) -> Result<String, VoiceError> {
    let bad = || VoiceError::Model("vibevoice: unreadable output".into());
    let v: Value = serde_json::from_str(raw).map_err(|_| bad())?;
    let text = match v.get("segments").and_then(Value::as_array) {
        Some(segs) => segs.iter().filter_map(|s| s.get("text").and_then(Value::as_str)).collect::<Vec<_>>().join(" "),
        None => v.get("text").and_then(Value::as_str).ok_or_else(bad)?.to_owned(),
    };
    let text = super::clean_transcript(&text);
    if text.is_empty() { Err(VoiceError::Silence) } else { Ok(text) }
}

/// A `VibeVoice` worker reached through kun's compute pool: create the job, upload the WAV,
/// mark it ready, poll until done, read the output file.
pub struct VibeVoiceRemote {
    pub api: Arc<crate::network::api::HttpApi>,
    pub timeout: Duration,
    pub poll: Duration,
}

impl VibeVoiceRemote {
    /// # Errors
    /// When no kun sign-in exists on this computer.
    pub fn from_process() -> Result<Self, VoiceError> {
        let api = crate::network::api::HttpApi::from_process().map_err(|e| VoiceError::Model(e.to_string()))?;
        Ok(Self { api: Arc::new(api), timeout: Duration::from_mins(20), poll: Duration::from_secs(5) })
    }

    async fn run(&self, pcm: &[f32], lang: Option<&str>, hotwords: &[String], id: &mut Option<String>) -> Result<Transcript, VoiceError> {
        use crate::{
            network::api,
            pool::model::{CreateResponse, PoolList},
            tasks::upload,
        };
        let err = |e: &dyn std::fmt::Display| VoiceError::Model(format!("vibevoice: {e}"));
        let started = Instant::now();
        let wav = encode_wav(pcm);
        if wav.len() > 25 * 1024 * 1024 {
            return Err(VoiceError::Invalid("clip too long for one vibevoice job"));
        }
        let name = "audio.wav";
        let body = json!({
            "kind": JOB_KIND,
            "params": job_params(lang, hotwords),
            "files": [{ "name": name, "size": wav.len(), "contentType": "audio/wav" }],
            "needs": { "gpu": true },
        });
        let created: CreateResponse = api::post_json(&*self.api, "/api/machine/pool", &body).await.map_err(|e| err(&e))?;
        *id = Some(created.job.id.clone());
        let up = created.uploads.iter().find(|u| u.name == name).ok_or_else(|| err(&"no upload link"))?;
        let file = std::env::temp_dir().join(format!("kun-voice-{}-{}.wav", std::process::id(), created.job.id));
        tokio::fs::write(&file, &wav).await.map_err(|e| err(&e))?;
        let target = upload::UploadTarget {
            name: name.into(),
            key: String::new(),
            put_url: up.put_url.clone(),
            public_url: String::new(),
            content_type: "audio/wav".into(),
        };
        let client = upload::put_client().map_err(|e| err(&e))?;
        let put = upload::put_file(&client, &target, &file, wav.len() as u64, Arc::new(|_| {})).await;
        let _ = tokio::fs::remove_file(&file).await;
        put.map_err(|e| err(&e))?;
        api::post_json::<Value>(&*self.api, "/api/machine/pool/ready", &json!({ "id": created.job.id })).await.map_err(|e| err(&e))?;
        let deadline = Instant::now() + self.timeout;
        loop {
            tokio::time::sleep(self.poll).await;
            if Instant::now() > deadline {
                return Err(err(&"timed out"));
            }
            let list: PoolList = api::get_json(&*self.api, "/api/machine/pool").await.map_err(|e| err(&e))?;
            let Some(job) = list.mine.iter().find(|j| j.id == created.job.id) else { continue };
            match job.status.as_str() {
                "done" => {
                    let url = job.outputs.iter().flatten().find_map(|f| f.get_url.clone()).ok_or_else(|| err(&"no output"))?;
                    let raw = client.get(url).send().await.map_err(|e| err(&e))?.text().await.map_err(|e| err(&e))?;
                    let text = parse_output(&raw)?;
                    let language = lang.unwrap_or("auto").to_owned();
                    return Ok(Transcript { text, language, millis: u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX) });
                }
                "failed" | "cancelled" => return Err(err(&format!("job {}", job.status))),
                _ => {}
            }
        }
    }
}

impl SttEngine for VibeVoiceRemote {
    async fn transcribe<'a>(&'a self, pcm16k: &'a [f32], lang: Option<&'a str>, hotwords: &'a [String]) -> Result<Transcript, VoiceError> {
        let mut id = None;
        let out = self.run(pcm16k, lang, hotwords, &mut id).await;
        if let (Err(_), Some(id)) = (&out, id) {
            let _ = crate::network::api::post_json::<Value>(&*self.api, "/api/machine/pool/cancel", &json!({ "id": id })).await;
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Fake(Result<&'static str, ()>);
    impl SttEngine for Fake {
        fn transcribe<'a>(&'a self, _: &'a [f32], _: Option<&'a str>, _: &'a [String]) -> impl Future<Output = Result<Transcript, VoiceError>> + Send + 'a {
            let r = self.0;
            async move {
                r.map(|t| Transcript { text: t.into(), language: "en".into(), millis: 1 }).map_err(|()| VoiceError::Model("boom".into()))
            }
        }
    }

    fn cfg(engine: EngineSetting, remote: bool) -> VoiceConfig {
        VoiceConfig { engine, remote }
    }

    #[test]
    fn auto_uses_vibevoice_only_for_long_clips_with_a_remote() {
        let long = LONG_CLIP_SECS * 16_000 + 1;
        let short = LONG_CLIP_SECS * 16_000;
        assert!(wants_vibevoice(cfg(EngineSetting::Auto, true), long));
        assert!(!wants_vibevoice(cfg(EngineSetting::Auto, true), short));
        assert!(!wants_vibevoice(cfg(EngineSetting::Auto, false), long));
        assert!(!wants_vibevoice(cfg(EngineSetting::Whisper, true), long));
        assert!(wants_vibevoice(cfg(EngineSetting::Vibevoice, false), 10));
    }

    #[tokio::test]
    async fn any_vibevoice_failure_falls_back() {
        let ok = Fake(Ok("whisper text"));
        let bad = Fake(Err(()));
        let t = with_fallback(Some(&bad), &ok, &[0.0], None, &[]).await.unwrap();
        assert_eq!(t.text, "whisper text");
        let t = with_fallback(Some(&Fake(Ok("remote"))), &ok, &[0.0], None, &[]).await.unwrap();
        assert_eq!(t.text, "remote");
        let t = with_fallback(None::<&Fake>, &ok, &[0.0], None, &[]).await.unwrap();
        assert_eq!(t.text, "whisper text");
        assert!(with_fallback(Some(&bad), &bad, &[0.0], None, &[]).await.is_err());
    }

    #[test]
    fn wav_header_is_valid() {
        let w = encode_wav(&[0.0, 1.0, -1.0]);
        assert_eq!(&w[..4], b"RIFF");
        assert_eq!(&w[8..16], b"WAVEfmt ");
        assert_eq!(w.len(), 44 + 6);
        assert_eq!(u32::from_le_bytes(w[40..44].try_into().unwrap()), 6);
        assert_eq!(i16::from_le_bytes([w[46], w[47]]), i16::MAX);
        assert_eq!(i16::from_le_bytes([w[48], w[49]]), -i16::MAX);
    }

    #[test]
    fn output_shapes() {
        let segs = r#"{"segments":[{"start_time":0,"end_time":1,"speaker_id":0,"text":"hello"},{"text":"world"}]}"#;
        assert_eq!(parse_output(segs).unwrap(), "hello world");
        assert_eq!(parse_output(r#"{"text":" hi  there "}"#).unwrap(), "hi there");
        assert!(parse_output("nope").is_err());
        assert!(matches!(parse_output(r#"{"text":"  "}"#), Err(VoiceError::Silence)));
    }

    #[test]
    fn params_cap_and_config_defaults() {
        let words: Vec<String> = (0..100).map(|i| i.to_string()).collect();
        assert_eq!(job_params(Some("ar"), &words)["hotwords"].as_array().unwrap().len(), 60);
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(load_config_in(dir.path()), VoiceConfig::default());
        std::fs::write(dir.path().join("voice.json"), r#"{"engine":"vibevoice"}"#).unwrap();
        assert_eq!(load_config_in(dir.path()).engine, EngineSetting::Vibevoice);
        assert_eq!(EngineSetting::parse(" Auto "), Some(EngineSetting::Auto));
        assert_eq!(EngineSetting::parse("x"), None);
    }
}
