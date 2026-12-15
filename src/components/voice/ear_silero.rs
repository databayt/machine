//! Silero through whisper.cpp (`WhisperVadContext`), on the CPU with one thread (one and two cost the same here): the `Net` of a conversation's gate, its
//! model file, and the background download. The file is MIT licensed (885 098 bytes).

use std::{
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
};

use whisper_rs::{WhisperVadContext, WhisperVadContextParams};

use super::{Load, Loader, Net};
use crate::voice::model;

pub const FILE: &str = "ggml-silero-v6.2.0.bin";
pub const URL: &str = "https://huggingface.co/ggml-org/whisper-vad/resolve/9ffd54a1e1ee413ddf265af9913beaf518d1639b/ggml-silero-v6.2.0.bin";
pub const SIZE: u64 = 885_098;
pub const SHA256: &str = "2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987";
const THREADS: i32 = 1;

pub struct Silero(WhisperVadContext);

impl Net for Silero {
    fn windows(&mut self, pcm: &[f32]) -> Option<Vec<f32>> {
        self.0.detect_speech(pcm).ok()?;
        Some(self.0.probabilities().to_vec())
    }
}

#[must_use]
pub fn path() -> PathBuf {
    model::models_dir().join(FILE)
}

#[must_use]
pub fn ready() -> bool {
    std::fs::metadata(path()).is_ok_and(|m| m.len() == SIZE)
}

/// Routes whisper.cpp's logs to `tracing`, where the app's filter keeps the errors and drops the several info lines
/// each call writes. Idempotent.
pub fn quiet() {
    whisper_rs::install_logging_hooks();
}

/// The model's loader: waits while the file is missing, gives up when it will not load.
#[must_use]
pub fn loader() -> Loader {
    with_threads(THREADS)
}

/// `loader` with another thread count (the measurement tries one and two).
#[must_use]
pub fn with_threads(threads: i32) -> Loader {
    Box::new(move || {
        if !ready() {
            return Load::Wait;
        }
        quiet();
        let mut params = WhisperVadContextParams::default();
        params.set_n_threads(threads);
        params.set_use_gpu(false);
        if let Some(Ok(ctx)) = path().to_str().map(|p| WhisperVadContext::new(p, params)) {
            return Load::Ready(Box::new(Silero(ctx)));
        }
        tracing::warn!("voice ear: the speech model would not load; loudness alone decides");
        Load::Never
    })
}

static FETCHING: AtomicBool = AtomicBool::new(false);

/// Fetches the model in the background when it is missing; never waits, and one download at a time.
pub fn fetch_missing() {
    if ready() || FETCHING.swap(true, Ordering::AcqRel) {
        return;
    }
    tauri::async_runtime::spawn(async {
        let got = model::fetch(URL, SIZE, SHA256, &path(), |_| {}).await;
        if let Err(e) = got {
            tracing::warn!("voice ear: the speech model did not download: {e}");
        }
        FETCHING.store(false, Ordering::Release);
    });
}
