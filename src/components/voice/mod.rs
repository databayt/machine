//! voice — push-to-talk speech-to-text that stays on the computer, plus spoken replies.
//!
//! The webview captures the microphone (`getUserMedia` + `AudioWorklet`) and sends raw f32 mono
//! PCM; Rust resamples to 16 kHz and runs whisper.cpp (`whisper-rs`, cargo feature `voice`)
//! on a multilingual ggml model (`base` by default, `small` on request). Replies are spoken with the OS voices.

mod actions;
pub mod audio;
pub mod engine;
mod flight;
pub mod hotwords;
pub mod model;
mod queries;
mod transcript;
pub mod tts;
mod types;

pub use flight::{Flight, Pass};
pub use model::{Model, ModelEvent};
pub use transcript::{clean_transcript, needs_rerun, parse_hint};
pub use types::{ModelStatus, Transcript, VoiceError, VoiceStatus};

#[cfg(test)]
use queries::status_now;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("voice").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
