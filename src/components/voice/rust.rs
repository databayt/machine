//! voice — push-to-talk speech-to-text that stays on the computer, plus spoken replies.
//!
//! The webview captures the microphone (`getUserMedia` + `AudioWorklet`) and sends raw f32 mono
//! PCM; Rust resamples to 16 kHz and runs whisper.cpp (`whisper-rs`, cargo feature `voice`)
//! on a multilingual ggml model (`base` by default, `small` on request). Replies are spoken with the OS voices.

#[path = "audio.rs"]
pub mod audio;
#[path = "engine.rs"]
pub mod engine;
#[path = "hotwords.rs"]
pub mod hotwords;
#[path = "model.rs"]
pub mod model;
#[path = "tts.rs"]
pub mod tts;

use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Runtime,
    ipc::{Channel, InvokeBody, Request},
    plugin::{Builder, TauriPlugin},
};
use ts_rs::TS;

pub use model::{Model, ModelEvent};

#[derive(Debug, thiserror::Error)]
pub enum VoiceError {
    #[error("{0}")]
    Invalid(&'static str),
    #[error("التسجيل قصير جدًا · the recording is too short")]
    TooShort,
    #[error("لم نسمع صوتًا · no speech was heard")]
    Silence,
    #[error(
        "الصوت غير مفعّل في هذا الإصدار · voice is not built into this version (build with the `voice` feature)"
    )]
    NotBuilt,
    #[error("نموذج الصوت غير محمّل بعد · the speech model is not downloaded yet")]
    NoModel,
    #[error("model: {0}")]
    Model(String),
    #[error("download: {0}")]
    Download(String),
    #[error("whisper: {0}")]
    Whisper(String),
    #[error("speech: {0}")]
    Speak(String),
    #[error("تنزيل النموذج جارٍ بالفعل · the model is already downloading")]
    Busy,
}

impl Serialize for VoiceError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// What the UI needs to decide which controls to show.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub struct VoiceStatus {
    /// Whisper is compiled in.
    pub built: bool,
    /// The default model (`base`) is downloaded.
    pub model_ready: bool,
    pub model_mb: u32,
    /// Every selectable model and whether it is on disk.
    pub models: Vec<ModelStatus>,
    pub models_dir: String,
    /// The OS can speak replies.
    pub tts: bool,
    /// The Arabic voice that will be used, when the OS reports one.
    pub arabic_voice: Option<String>,
}

/// One selectable speech model.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub struct ModelStatus {
    /// `base` or `small`.
    pub id: String,
    pub mb: u32,
    pub ready: bool,
    pub default: bool,
}

/// One transcription.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "voice/types.ts")]
pub struct Transcript {
    pub text: String,
    /// ISO code whisper settled on (`ar`, `en`, ...).
    pub language: String,
    pub millis: u32,
}

/// The hint the page passes: `ar`, `en`, or `auto`.
#[must_use]
pub fn parse_hint(raw: Option<&str>) -> Option<&'static str> {
    match raw.map(str::trim) {
        Some("ar") => Some("ar"),
        Some("en") => Some("en"),
        _ => None,
    }
}

/// Languages we accept as-is from auto-detection; anything else is re-run with the page's
/// hint (short Arabic is often mis-detected as Persian or Urdu).
#[must_use]
pub fn needs_rerun(detected: &str, hint: Option<&str>) -> bool {
    hint.is_some_and(|h| detected != h && detected != "ar" && detected != "en")
}

/// Tidies whisper output: trims, collapses whitespace, drops the bracketed non-speech tags
/// whisper emits for silence and noise (`[BLANK_AUDIO]`, `(music)`).
#[must_use]
pub fn clean_transcript(raw: &str) -> String {
    let mut out = String::new();
    let mut depth = 0u32;
    for c in raw.chars() {
        match c {
            '[' | '(' => depth += 1,
            ']' | ')' if depth > 0 => depth -= 1,
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn header<'a>(request: &'a Request<'_>, name: &str) -> Option<&'a str> {
    request.headers().get(name).and_then(|v| v.to_str().ok())
}

/// The last `voice_status`, kept in memory 60 s and on disk 24 h: `say -v ?` costs a second or more, so
/// a launch answers from the last run's snapshot and refreshes behind it (`voice://fresh`).
static STATUS: crate::ttl::swr::Swr<(), VoiceStatus> =
    crate::ttl::swr::Swr::new("voice_status", Duration::from_secs(60)).max_age(Duration::from_hours(24));

/// `voice_status` — what is ready on this machine. Served from the snapshot when there is one; a
/// changed answer follows as a `voice://fresh` event carrying the new [`VoiceStatus`].
#[tauri::command]
async fn voice_status<R: Runtime>(app: AppHandle<R>) -> VoiceStatus {
    let served: Result<_, std::convert::Infallible> = STATUS
        .get(
            &(),
            false,
            |_| async { Ok(status_now().await) },
            move |fresh| {
                let _ = app.emit("voice://fresh", fresh);
            },
        )
        .await;
    match served {
        Ok((status, _)) => status,
        Err(never) => match never {},
    }
}

async fn status_now() -> VoiceStatus {
    let (tts, arabic_voice) = tts::availability().await;
    VoiceStatus {
        built: cfg!(feature = "voice"),
        model_ready: model::is_ready(&model::model_path(Model::DEFAULT), Model::DEFAULT),
        model_mb: Model::DEFAULT.mb(),
        models: Model::ALL
            .iter()
            .map(|&m| ModelStatus {
                id: m.id().into(),
                mb: m.mb(),
                ready: model::is_ready(&model::model_path(m), m),
                default: m == Model::DEFAULT,
            })
            .collect(),
        models_dir: model::models_dir().display().to_string(),
        tts,
        arabic_voice,
    }
}

/// `download_model` — fetch a speech model once (`model`: `base` by default, or `small`),
/// streaming progress to the UI.
#[tauri::command]
async fn download_model(
    model: Option<String>,
    on_progress: Channel<ModelEvent>,
) -> Result<(), VoiceError> {
    let model = Model::parse(model.as_deref())?;
    #[cfg(feature = "voice")]
    {
        use std::sync::atomic::{AtomicBool, Ordering};
        static BUSY: AtomicBool = AtomicBool::new(false);
        if BUSY.swap(true, Ordering::AcqRel) {
            return Err(VoiceError::Busy);
        }
        let result = model::ensure(model, |e| {
            let _ = on_progress.send(e);
        })
        .await;
        BUSY.store(false, Ordering::Release);
        tts::forget_voices().await;
        STATUS.invalidate();
        result.map(|_| ())
    }
    #[cfg(not(feature = "voice"))]
    {
        let _ = (model, on_progress);
        Err(VoiceError::NotBuilt)
    }
}

/// `transcribe` — raw body: little-endian f32 mono samples. Headers: `x-rate` (Hz of the
/// samples), `x-lang` (`ar` / `en` / `auto`), optional `x-model` (`base` default / `small`) and
/// optional `x-dept` (the department whose phrases become the first hotwords).
#[tauri::command]
async fn transcribe(request: Request<'_>) -> Result<Transcript, VoiceError> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err(VoiceError::Invalid("send raw PCM bytes"));
    };
    let rate: u32 = header(&request, "x-rate")
        .and_then(|v| v.parse().ok())
        .ok_or(VoiceError::Invalid("x-rate header"))?;
    let hint = parse_hint(header(&request, "x-lang"));
    let pcm = audio::prepare(bytes, rate)?;
    let model = Model::parse(header(&request, "x-model"))?;
    let path = model::model_path(model);
    if !cfg!(feature = "voice") {
        return Err(VoiceError::NotBuilt);
    }
    if !model::is_ready(&path, model) {
        return Err(VoiceError::NoModel);
    }
    let vocab = kun_home().map(|d| hotwords::load_vocab(&d)).unwrap_or_default();
    let words = hotwords::hotword_list(&vocab, header(&request, "x-dept"));
    let cfg = engine::load_config();
    let local = engine::WhisperLocal { path };
    let remote = if engine::wants_vibevoice(cfg, pcm.len()) {
        engine::VibeVoiceRemote::from_process().ok()
    } else {
        None
    };
    engine::with_fallback(remote.as_ref(), &local, &pcm, hint, &words).await
}

/// `voice_engine` — the saved `voice.engine`: `auto`, `whisper` or `vibevoice`.
#[tauri::command(async)]
fn voice_engine() -> engine::EngineSetting {
    engine::load_config().engine
}

/// `set_voice_engine` — save `voice.engine`.
#[tauri::command]
async fn set_voice_engine(engine: String) -> Result<(), VoiceError> {
    let setting = engine::EngineSetting::parse(&engine).ok_or(VoiceError::Invalid("engine must be auto, whisper or vibevoice"))?;
    let saved = engine::save_engine(setting);
    tts::forget_voices().await;
    saved
}

/// `~/.kun` (the vocabulary file lives beside the machine folder).
fn kun_home() -> Option<std::path::PathBuf> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Some(std::path::PathBuf::from(p)),
        _ => dirs::home_dir().map(|h| h.join(".kun")),
    }
}

/// `speak` — read `text` aloud in `lang` (`ar` or `en`) with the OS voice.
#[tauri::command]
async fn speak(text: String, lang: String) -> Result<(), VoiceError> {
    let lang = parse_hint(Some(&lang)).ok_or(VoiceError::Invalid("lang must be ar or en"))?;
    tts::speak(&text, lang).await
}

/// `stop_speaking` — cut off a reply being read.
#[tauri::command(async)]
fn stop_speaking() {
    tts::stop();
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("voice")
        .invoke_handler(tauri::generate_handler![
            voice_status,
            download_model,
            transcribe,
            voice_engine,
            set_voice_engine,
            speak,
            stop_speaking
        ])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
