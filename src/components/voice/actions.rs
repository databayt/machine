use tauri::{
    AppHandle, Emitter, Runtime,
    ipc::{Channel, Invoke, InvokeBody, Request},
};

use super::{
    audio, engine,
    flight::FLIGHT,
    hotwords, model,
    model::{Model, ModelEvent},
    queries::{STATUS, header, kun_home, scope_of, status_now},
    transcript::parse_hint,
    tts,
    types::{Transcript, VoiceError, VoiceStatus},
};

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
/// samples), `x-lang` (`ar` / `en` / `auto`), optional `x-model` (`base` default / `small`),
/// optional `x-dept` (the department whose phrases become hotwords) and `x-repo`, `x-sub`, `x-block`
/// (what the chat is about: their names lead the hotwords). `x-partial: 1` is a live draft: it always
/// runs on the `base` model, one greedy pass, and returns [`VoiceError::PartialBusy`] at once when a
/// draft or a final pass is already running.
#[tauri::command]
async fn transcribe(request: Request<'_>) -> Result<Transcript, VoiceError> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err(VoiceError::Invalid("send raw PCM bytes"));
    };
    let partial = header(&request, "x-partial").is_some_and(|v| v.trim() == "1");
    let _busy = crate::health::busy();
    let _pass = if partial { FLIGHT.partial()? } else { FLIGHT.final_pass() };
    let rate: u32 = header(&request, "x-rate")
        .and_then(|v| v.parse().ok())
        .ok_or(VoiceError::Invalid("x-rate header"))?;
    let hint = parse_hint(header(&request, "x-lang"));
    let pcm = audio::prepare(bytes, rate)?;
    let model = if partial { Model::DEFAULT } else { Model::parse(header(&request, "x-model"))? };
    let path = model::model_path(model);
    if !cfg!(feature = "voice") {
        return Err(VoiceError::NotBuilt);
    }
    if !model::is_ready(&path, model) {
        return Err(VoiceError::NoModel);
    }
    let vocab = kun_home().map(|d| hotwords::load_vocab(&d)).unwrap_or_default();
    let scope = scope_of(&request);
    let words = hotwords::hotword_list_in(&vocab, &scope.as_scope());
    let cfg = engine::load_config();
    let local = engine::WhisperLocal { path, partial };
    // A draft never leaves the computer and never waits for a remote worker.
    let remote = if !partial && engine::wants_vibevoice(cfg, pcm.len()) {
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

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        voice_status,
        download_model,
        transcribe,
        voice_engine,
        set_voice_engine,
        speak,
        stop_speaking
    ]
}
