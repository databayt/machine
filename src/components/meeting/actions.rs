//! The commands of a live transcript: start, feed, end a speaker, stop, and the save rule (`transcript.rs` holds the logic).

use std::sync::Arc;
use std::{
    sync::{
        LazyLock, Mutex, PoisonError,
        atomic::{AtomicU32, Ordering},
    },
    time::{Duration, Instant},
};

use tauri::ipc::{Channel, InvokeBody, Request};

use super::{
    MeetError, check_uid, summary,
    transcript::{Emit, Limits, Setup, Transcript},
    transcript_md,
    transcript_save::{class_now, department_now, may_save},
    transcript_types::{Appended, Line, TranscriptEvent},
    transcript_wire::parse_feed,
};
use crate::voice::{
    VoiceError, engine, hotwords,
    lexicon::Lexicon,
    lexicon_load, lexicon_tr,
    model::{self, Model},
    session::{Transcriber, WhisperTranscriber},
};

/// The transcript that runs now, with its id.
type Slot = Mutex<Option<(u32, Arc<Transcript>)>>;
static CURRENT: LazyLock<Slot> = LazyLock::new(|| Mutex::new(None));
static NEXT: AtomicU32 = AtomicU32::new(0);

/// The last piece of a speaker who stopped may take this long.
const SAFETY: Duration = Duration::from_secs(15);
/// `stop` waits this long for every speaker's last piece.
const WAIT: Duration = Duration::from_secs(30);
/// The most lines `transcript_append` accepts from the page.
const LINES_MAX: usize = 50_000;

fn current() -> std::sync::MutexGuard<'static, Option<(u32, Arc<Transcript>)>> {
    CURRENT.lock().unwrap_or_else(PoisonError::into_inner)
}

fn find(id: u32) -> Option<Arc<Transcript>> {
    current()
        .as_ref()
        .filter(|(i, _)| *i == id)
        .map(|(_, t)| Arc::clone(t))
}

/// The hotwords of the person's department (the dictation's list, without the repo scope), and the lexicon that made them,
/// which also corrects every line (`lexicon_tr.rs`).
pub(super) fn hot_prompt() -> (String, Arc<Lexicon>) {
    let home = match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Some(std::path::PathBuf::from(p)),
        _ => dirs::home_dir().map(|h| h.join(".kun")),
    };
    let vocab = home.map(|d| hotwords::load_vocab(&d)).unwrap_or_default();
    let lex = lexicon_load::current();
    let department = department_now();
    let scope = hotwords::Scope { department: department.as_deref(), ..hotwords::Scope::default() };
    (hotwords::build_prompt(&hotwords::hotword_list_with(&vocab, &scope, &lex)), lex)
}

/// The speech model of a transcript: `small` when it is on disk, as for a dictation. On a scripted meeting of two people
/// it left 12.8% of the Arabic words wrong and `base` 27.7%, and lost no line (`replay.rs`, 22 December).
fn decoder() -> Option<std::path::PathBuf> {
    [Model::Small, Model::DEFAULT]
        .into_iter()
        .map(|m| (model::model_path(m), m))
        .find_map(|(path, m)| model::is_ready(&path, m).then_some(path))
}

/// A transcript as the app makes it; the replay (`replay.rs`) measures this one.
pub(super) fn setup(
    path: std::path::PathBuf,
    hot: String,
    lex: Arc<Lexicon>,
    lang: &str,
    emit: Emit,
) -> Setup {
    let whisper = WhisperTranscriber {
        final_model: path,
        draft_model: None,
    };
    Setup {
        transcriber: lexicon_tr::Fixing::wrap(Arc::new(whisper) as Arc<dyn Transcriber>, lex, hot.clone()),
        hot_prompt: hot,
        fallback_lang: if lang == "ar" { "ar" } else { "en" }.to_owned(),
        limits: Limits::default(),
        emit,
        safety: SAFETY,
        wait: WAIT,
    }
}

/// `transcript_start` — begins a transcript of the room of event `uid`; `lang` is the page's (`ar` or `en`). The page then
/// sends audio with `transcript_feed` and gets a `TranscriptEvent` on `on_event` for every finished sentence. Returns the id.
/// Refused while another transcript runs, and without the dictation model.
#[tauri::command]
pub(super) async fn transcript_start(
    uid: String,
    lang: String,
    on_event: Channel<TranscriptEvent>,
) -> Result<u32, MeetError> {
    check_uid(&uid)?;
    if !cfg!(feature = "voice") {
        return Err(VoiceError::NotBuilt.into());
    }
    let path = decoder().ok_or(VoiceError::NoModel)?;
    if current().as_ref().is_some_and(|(_, t)| t.running()) {
        return Err(MeetError::Busy);
    }
    let (hot, lex) = tokio::task::spawn_blocking(hot_prompt)
        .await
        .unwrap_or_default();
    let warm = path.clone();
    tokio::task::spawn_blocking(move || {
        if let Err(e) = engine::warm(&warm) {
            tracing::warn!("transcript warm-up: {e}");
        }
    });
    let emit: Emit = Arc::new(move |e| {
        let _ = on_event.send(e);
    });
    let setup = setup(path, hot, lex, &lang, emit);
    let mut slot = current();
    if slot.as_ref().is_some_and(|(_, t)| t.running()) {
        return Err(MeetError::Busy);
    }
    if let Some((_, old)) = slot.take() {
        old.cancel();
    }
    let id = NEXT.fetch_add(1, Ordering::AcqRel) + 1;
    *slot = Some((id, Arc::new(Transcript::new(setup, Instant::now()))));
    Ok(id)
}

/// `transcript_feed` — raw body: little-endian f32 mono samples. Headers: `x-transcript` (the id), `x-track` (the
/// participant identity) and `x-name` (their name), both percent-encoded, and `x-rate` (Hz of the samples).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // tauri hands the request over by value
pub(super) fn transcript_feed(request: Request<'_>) -> Result<(), MeetError> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err(MeetError::Invalid("send raw PCM bytes"));
    };
    let feed = parse_feed(request.headers(), bytes)?;
    find(feed.id)
        .ok_or(MeetError::Unknown)?
        .feed(&feed.track, &feed.name, feed.pcm)
}

/// `transcript_end_track` — a speaker left the room: their last piece is decoded and their place is free.
#[tauri::command]
pub(super) fn transcript_end_track(id: u32, track: &str) {
    if let Some(t) = find(id) {
        t.end_track(track);
    }
}

/// `transcript_stop` — ends the transcript, waits for the last pieces and returns every line in time order.
#[tauri::command]
pub(super) async fn transcript_stop(id: u32) -> Result<Vec<Line>, MeetError> {
    let t = {
        let mut slot = current();
        if slot.as_ref().is_none_or(|(i, _)| *i != id) {
            return Err(MeetError::Unknown);
        }
        slot.take().map(|(_, t)| t).ok_or(MeetError::Unknown)?
    };
    tokio::task::spawn_blocking(move || t.stop())
        .await
        .map_err(|_| MeetError::Unknown)
}

/// `transcript_may_save` — whether the person's department lets a transcript be written into the note.
#[tauri::command]
pub(super) async fn transcript_may_save() -> bool {
    tokio::task::spawn_blocking(|| may_save(class_now()))
        .await
        .unwrap_or(false)
}

/// `transcript_append` — the note's text with the transcript's section after it, as many lines as fit in a note.
/// Refused in a private department.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // an async command cannot borrow its arguments
pub(super) async fn transcript_append(
    existing: String,
    lines: Vec<Line>,
    lang: String,
) -> Result<Appended, MeetError> {
    if lines.len() > LINES_MAX {
        return Err(MeetError::Invalid("too many lines"));
    }
    if !tokio::task::spawn_blocking(|| may_save(class_now()))
        .await
        .unwrap_or(false)
    {
        return Err(MeetError::Private);
    }
    Ok(transcript_md::append(
        &existing,
        &lines,
        &lang,
        crate::notes::store::MAX_BODY,
    ))
}

/// `transcript_summary` — the minutes of a saved transcript as a section for its note (`summary.rs`), by the person's own
/// Claude. `null` in a private department, for a few words, and when Claude could not: the note then stays as it is.
#[tauri::command]
pub(super) async fn transcript_summary(lines: Vec<Line>, lang: String) -> Option<String> {
    if lines.len() > LINES_MAX || !tokio::task::spawn_blocking(|| may_save(class_now())).await.unwrap_or(false) {
        return None;
    }
    summary::ask(summary::MODEL, &lines)
        .await
        .map(|m| summary::markdown(&m, &lang))
}

/// `transcript_place` — the note as it is now with `section` above its transcript; `null` when there is no place for it.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // tauri hands the arguments over by value
pub(super) fn transcript_place(existing: String, section: String, lang: String) -> Option<String> {
    summary::place(&existing, &section, &lang, crate::notes::store::MAX_BODY)
}
