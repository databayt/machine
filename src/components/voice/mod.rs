//! voice — push-to-talk speech-to-text that stays on the computer, plus spoken replies.
//!
//! The webview captures the microphone (`getUserMedia` + `AudioWorklet`) and sends raw f32 mono
//! PCM; Rust resamples to 16 kHz and runs whisper.cpp (`whisper-rs`, cargo feature `voice`)
//! on a multilingual ggml model (`base` by default, `small` or `turbo` on request). `session` streams: it finds
//! pauses in the audio it is fed and sends each finished piece (see its docs). Replies are spoken with the OS voices.

mod actions;
mod actions_converse;
mod actions_hear;
mod actions_read;
mod actions_who;
mod actions_words;
pub mod audio;
pub mod cleanup;
pub mod converse;
mod doer;
pub mod ear;
mod early;
pub mod engine;
pub mod eval;
mod flight;
pub mod hear;
pub mod hotwords;
pub mod lexicon;
pub mod lexicon_cache;
pub mod lexicon_common;
pub mod lexicon_load;
pub mod lexicon_pairs;
pub mod lexicon_tr;
pub mod mic;
#[cfg(windows)]
mod mic_win;
pub mod model;
mod namefix;
mod queries;
mod read_aloud;
mod say_names;
pub mod session;
pub mod sound;
mod speaker;
#[cfg(target_os = "macos")]
mod speaker_av;
#[cfg(windows)]
mod speaker_win;
mod talk;
mod transcript;
pub mod tts;
pub mod turn_judge;
pub mod turnlog;
mod types;
mod validation;

pub use flight::{Flight, Pass};
pub use model::{Model, ModelEvent};
pub use transcript::{clean_transcript, needs_rerun, parse_hint};
pub use validation::ensure_live;
pub use types::{ModelStatus, Transcript, VoiceError, VoiceStatus};

#[cfg(test)]
use queries::status_now;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("voice").invoke_handler(actions::handler()).on_page_load(|webview, payload| mic::on_page(webview, payload.url())).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;

#[cfg(test)]
#[path = "bench_test.rs"]
mod bench;
