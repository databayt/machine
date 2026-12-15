use tauri::{
    AppHandle, Emitter, Runtime,
    ipc::{Channel, Invoke, InvokeBody, Request},
};

use super::{
    actions_converse, actions_who, audio, engine,
    flight::FLIGHT,
    hotwords, model,
    model::{Model, ModelEvent},
    queries::{STATUS, header, kun_home, scope_from, scope_of, status_now},
    converse::CURRENT,
    session::{self, SessionConfig, Slot, WhisperTranscriber},
    transcript::parse_hint,
    tts, turnlog,
    types::{SessionEvent, Transcript, VoiceError, VoiceStatus},
    validation,
};

/// The one dictation session that is current.
pub(super) static SESSIONS: std::sync::LazyLock<Slot> = std::sync::LazyLock::new(Slot::default);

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
/// draft or a final pass is already running. `x-warm: 1` transcribes nothing: it loads `x-model` and
/// the draft model behind the reply, so the first pass of a dictation does not wait for a cold load.
#[tauri::command]
async fn transcribe(request: Request<'_>) -> Result<Transcript, VoiceError> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err(VoiceError::Invalid("send raw PCM bytes"));
    };
    if header(&request, "x-warm").is_some_and(|v| v.trim() == "1") {
        warm_behind(Model::parse(header(&request, "x-model"))?);
        return Ok(Transcript { text: String::new(), language: String::new(), millis: 0 });
    }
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
    // A draft never leaves the computer and never waits for a remote worker; a private department's audio never leaves at all.
    let dept = header(&request, "x-dept").map(str::to_owned);
    let private_chat = header(&request, "x-private").is_some_and(|v| v.trim() == "1");
    let remote = if !partial && !private_chat && engine::wants_vibevoice(cfg, pcm.len()) && validation::audio_may_leave(dept.as_deref()).await {
        engine::VibeVoiceRemote::from_process().ok()
    } else {
        None
    };
    let heard = engine::with_fallback(remote.as_ref(), &local, &pcm, hint, &words).await?;
    if !partial {
        let lang = hint.unwrap_or(&heard.language);
        validation::capture(&validation::Heard { raw: bytes, rate, lang, dept: dept.as_deref(), private_chat, draft: &heard.text });
    }
    Ok(heard)
}

/// Loads `model` and the draft model, those that are on disk, on a blocking thread.
fn warm_behind(model: Model) {
    let paths: Vec<_> = [model, Model::DEFAULT]
        .into_iter()
        .map(|m| (model::model_path(m), m))
        .filter(|(path, m)| model::is_ready(path, *m))
        .map(|(path, _)| path)
        .collect();
    tokio::task::spawn_blocking(move || {
        for path in paths {
            if let Err(e) = engine::warm(&path) {
                tracing::warn!("voice warm-up: {e}");
            }
        }
    });
}

/// `voice_session_start` — begins a streaming dictation: the page then sends small chunks with
/// `voice_session_feed` and gets `Interim` / `Final` / `Endpoint` / `Level` / `SilentInput` / `Error` /
/// `Closed` events on `on_event`, each carrying the returned id. Starting cancels the session before it.
/// `lang` is `ar` / `en` / `auto`; `model` is the final model (`base` default); the draft model is `base`.
/// `dept`, `repo`, `sub`, `block` scope the hotwords as for `transcribe`.
#[tauri::command]
async fn voice_session_start(
    lang: Option<String>,
    model: Option<String>,
    dept: Option<String>,
    repo: Option<String>,
    sub: Option<String>,
    block: Option<String>,
    on_event: Channel<SessionEvent>,
) -> Result<u32, VoiceError> {
    let ready = prepare(lang.as_deref(), model.as_deref(), &scope_from(dept.as_deref(), repo.as_deref(), sub.as_deref(), block.as_deref()), true)?;
    let sink: session::Sink = std::sync::Arc::new(move |e| {
        let _ = on_event.send(e);
    });
    // A live conversation and a dictation never run together.
    CURRENT.cancel_all();
    Ok(SESSIONS.start(|id, active| {
        let mut cfg = SessionConfig::new(id, active, ready.hint, ready.hot_prompt);
        cfg.interims = ready.interims;
        cfg.who = super::actions_who::dictation_feed();
        session::spawn(cfg, ready.transcriber, sink)
    }))
}

/// What a listening session needs, checked and warmed.
pub(super) struct Prepared {
    pub transcriber: std::sync::Arc<WhisperTranscriber>,
    pub hint: Option<String>,
    pub hot_prompt: String,
    pub interims: bool,
}

/// The models, the hotwords and the language of a new session; loads both models behind the start, so the first piece does
/// not wait for a cold load. `drafts` is whether the session shows drafts: a conversation does not, so the draft model is
/// neither loaded nor used.
pub(super) fn prepare(lang: Option<&str>, model: Option<&str>, scope: &super::queries::OwnedScope, drafts: bool) -> Result<Prepared, VoiceError> {
    if !cfg!(feature = "voice") {
        return Err(VoiceError::NotBuilt);
    }
    let model = Model::parse(model)?;
    let final_model = model::model_path(model);
    if !model::is_ready(&final_model, model) {
        return Err(VoiceError::NoModel);
    }
    let draft = model::model_path(Model::DEFAULT);
    let draft_model = (drafts && model::is_ready(&draft, Model::DEFAULT)).then_some(draft);
    let vocab = kun_home().map(|d| hotwords::load_vocab(&d)).unwrap_or_default();
    let hot_prompt = hotwords::build_prompt(&hotwords::hotword_list_in(&vocab, &scope.as_scope()));
    let warm: Vec<_> = std::iter::once(final_model.clone()).chain(draft_model.clone()).collect();
    tokio::task::spawn_blocking(move || {
        for path in warm {
            if let Err(e) = engine::warm(&path) {
                tracing::warn!("voice warm-up: {e}");
            }
        }
    });
    Ok(Prepared {
        interims: draft_model.is_some(),
        transcriber: std::sync::Arc::new(WhisperTranscriber { final_model, draft_model }),
        hint: parse_hint(lang).map(str::to_owned),
        hot_prompt,
    })
}

/// `voice_session_feed` — raw body: little-endian f32 mono samples. Headers: `x-session` (the id
/// from start) and `x-rate` (Hz of the samples). Runs in order on the calling thread: it only
/// decodes, resamples and queues. A chunk for a session that is no longer current is dropped.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // tauri hands the request over by value
fn voice_session_feed(request: Request<'_>) -> Result<(), VoiceError> {
    let (id, pcm) = feed_args(&request)?;
    SESSIONS.feed(id, pcm);
    Ok(())
}

/// The session id and the 16 kHz samples of a feed request.
pub(super) fn feed_args(request: &Request<'_>) -> Result<(u32, Vec<f32>), VoiceError> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err(VoiceError::Invalid("send raw PCM bytes"));
    };
    let id: u32 = header(request, "x-session").and_then(|v| v.parse().ok()).ok_or(VoiceError::Invalid("x-session header"))?;
    let rate: u32 = header(request, "x-rate").and_then(|v| v.parse().ok()).ok_or(VoiceError::Invalid("x-rate header"))?;
    Ok((id, audio::resample_to_16k(&audio::decode_pcm(bytes)?, rate)?))
}

/// `voice_session_stop` — flush the last piece; `Closed` follows it.
#[tauri::command]
fn voice_session_stop(session: u32) {
    SESSIONS.stop(session);
}

/// `voice_session_cancel` — drop everything; no more events.
#[tauri::command]
fn voice_session_cancel(session: u32) {
    SESSIONS.cancel(session);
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
        voice_session_start,
        voice_session_feed,
        voice_session_stop,
        voice_session_cancel,
        voice_engine,
        set_voice_engine,
        speak,
        stop_speaking,
        actions_converse::voice_converse_start,
        actions_converse::voice_converse_feed,
        actions_converse::voice_converse_playback,
        actions_converse::voice_converse_interrupt,
        actions_converse::voice_converse_mute,
        actions_converse::voice_converse_stop,
        actions_converse::voice_converse_chat,
        turnlog::voice_turn_log,
        actions_who::voice_id_status,
        actions_who::voice_id_set,
        actions_who::voice_id_forget
    ]
}
