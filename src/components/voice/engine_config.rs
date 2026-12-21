use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::LONG_CLIP_SECS;
use crate::voice::{VoiceError, audio::WHISPER_HZ};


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

/// `voice.audio`: who opens the microphone and plays the replies of a live conversation (`sound.rs`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AudioSetting {
    /// Rust, and the page when the devices will not open.
    Native,
    #[default]
    Page,
}

/// `~/.kun/machine/voice.json`. `remote` says a `VibeVoice` worker exists in the pool, so `auto`
/// may use it; off by default.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct VoiceConfig {
    pub engine: EngineSetting,
    pub remote: bool,
    pub audio: AudioSetting,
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
    match std::env::var("KUN_VOICE_AUDIO").as_deref() {
        Ok("native") => cfg.audio = AudioSetting::Native,
        Ok("page") => cfg.audio = AudioSetting::Page,
        _ => {}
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
