use serde::{Deserialize, Serialize};
use ts_rs::TS;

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
    #[error("المسودة الحية مشغولة · a live draft is already running")]
    PartialBusy,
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
