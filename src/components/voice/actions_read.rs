//! The commands of the read-aloud screen (`read_aloud.rs`). The page sends a sentence's id and the sound; Rust owns the text,
//! the folder and what may be written. Nothing here leaves the computer, and no sentence or name is logged.

use std::path::Path;

use tauri::ipc::{InvokeBody, Request, Response};

use super::{
    audio, lexicon::Lexicon, lexicon_load, queries::header, read_aloud,
    types::{ReadSet, VoiceError},
};

async fn run<T: Send + 'static>(job: impl FnOnce(&Path, &Lexicon) -> Result<T, VoiceError> + Send + 'static) -> Result<T, VoiceError> {
    let lex = lexicon_load::current();
    tokio::task::spawn_blocking(move || job(&read_aloud::folder().ok_or(VoiceError::Invalid("no home folder"))?, &lex))
        .await
        .map_err(|_| VoiceError::Invalid("could not finish"))?
}

/// `voice_read_list` — the sixty sentences and which are recorded; the first call freezes them.
#[tauri::command]
pub(super) async fn voice_read_list() -> Result<ReadSet, VoiceError> {
    run(read_aloud::list).await
}

/// `voice_read_save` — raw body: little-endian f32 mono samples. Headers: `x-rate` (Hz) and `x-id` (the sentence).
#[tauri::command]
pub(super) async fn voice_read_save(request: Request<'_>) -> Result<ReadSet, VoiceError> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err(VoiceError::Invalid("send raw PCM bytes"));
    };
    let rate: u32 = header(&request, "x-rate").and_then(|v| v.parse().ok()).ok_or(VoiceError::Invalid("x-rate header"))?;
    let id = header(&request, "x-id").ok_or(VoiceError::Invalid("x-id header"))?.to_owned();
    let samples = audio::decode_pcm(bytes)?;
    run(move |dir, lex| read_aloud::save(dir, lex, &id, &samples, rate)).await
}

/// `voice_read_edit` — changes the words of a sentence to what the person says.
#[tauri::command]
pub(super) async fn voice_read_edit(id: String, text: String) -> Result<ReadSet, VoiceError> {
    run(move |dir, lex| read_aloud::edit(dir, lex, &id, &text)).await
}

/// `voice_read_clip` — the WAV bytes of one sentence.
#[tauri::command]
pub(super) async fn voice_read_clip(id: String) -> Result<Response, VoiceError> {
    run(move |dir, lex| read_aloud::clip(dir, lex, &id)).await.map(Response::new)
}

/// `voice_read_lock` — closes the set for good, once every sentence is recorded.
#[tauri::command]
pub(super) async fn voice_read_lock() -> Result<ReadSet, VoiceError> {
    run(read_aloud::lock).await
}
