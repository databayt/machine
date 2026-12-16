//! The `transcribe` command: a finished dictation, its live drafts, its early text and the warm-up.

use tauri::ipc::{InvokeBody, Request};

use super::{
    audio,
    early::Early,
    engine::{self, SttEngine},
    flight::FLIGHT,
    hotwords,
    model::{self, Model},
    queries::{header, kun_home, scope_of},
    transcript::parse_hint,
    types::{Transcript, VoiceError},
    validation,
};

/// The early text of the dictation that is recording.
static EARLY: Early = Early::new();

/// `transcribe` — raw body: little-endian f32 mono samples. Headers: `x-rate` (Hz of the
/// samples), `x-lang` (`ar` / `en` / `auto`), optional `x-model` (`base` default / `small`),
/// optional `x-dept` (the department whose phrases become hotwords) and `x-repo`, `x-sub`, `x-block`
/// (what the chat is about: their names lead the hotwords). `x-partial: 1` is a live draft: it always
/// runs on the `base` model, one greedy pass, and returns [`VoiceError::PartialBusy`] at once when a
/// draft or a final pass is already running. `x-warm: 1` transcribes nothing: it loads `x-model` and
/// the draft model behind the reply, so the first pass of a dictation does not wait for a cold load.
/// `x-early: <id>` decodes the start of dictation `id` while it still records (`early.rs`); `x-take: <id>` is its whole
/// clip, answered with the early text when nothing was said after it.
#[tauri::command]
pub(super) async fn transcribe(request: Request<'_>) -> Result<Transcript, VoiceError> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err(VoiceError::Invalid("send raw PCM bytes"));
    };
    if header(&request, "x-warm").is_some_and(|v| v.trim() == "1") {
        warm_behind(Model::parse(header(&request, "x-model"))?);
        return Ok(Transcript { text: String::new(), language: String::new(), millis: 0, early: false });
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
    if let Some(id) = header(&request, "x-early") {
        // A clip for a remote engine is decoded there, once, whole.
        if engine::wants_vibevoice(cfg, pcm.len()) {
            return Err(VoiceError::PartialBusy);
        }
        let answer = EARLY.offer(id, bytes.len() / size_of::<f32>());
        let heard = local.transcribe(&pcm, hint, &words).await?;
        answer.send_replace(Some(heard.clone()));
        return Ok(heard);
    }
    // A draft never leaves the computer and never waits for a remote worker; a private department's audio never leaves at all.
    let dept = header(&request, "x-dept").map(str::to_owned);
    let private_chat = header(&request, "x-private").is_some_and(|v| v.trim() == "1");
    let remote = if !partial && !private_chat && engine::wants_vibevoice(cfg, pcm.len()) && validation::audio_may_leave(dept.as_deref()).await {
        engine::VibeVoiceRemote::from_process().ok()
    } else {
        None
    };
    let early = match header(&request, "x-take") {
        Some(id) if remote.is_none() => EARLY.take(id, &audio::decode_pcm(bytes)?, rate).await,
        _ => None,
    };
    let heard = match early {
        Some(t) => t,
        None => engine::with_fallback(remote.as_ref(), &local, &pcm, hint, &words).await?,
    };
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
