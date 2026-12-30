//! The commands of a live conversation (`CONVERSE.md`). They sit beside the dictation commands and share their session slot:
//! starting either one cancels the other.

use std::sync::Arc;

use tauri::{
    AppHandle, Runtime,
    ipc::{Channel, InvokeBody, Request},
};

#[path = "actions_notice.rs"]
mod notice;

use super::{
    actions::{SESSIONS, feed_args, prepare},
    converse::{
        self, CURRENT, ConverseConfig,
        io::{Brain, Speaker},
        screen::Look,
    },
    queries::scope_from,
    talk::TalkBrain,
    types::{ChatTurn, ConverseEvent, VoiceError},
    validation::class_for,
};

/// The voice of replies. A neural speaker is one more `Speaker` chosen here; nothing else changes. On the Mac the OS
/// voices render in-process (machine#202), with `say` behind them. On Windows the installed voices render in-process
/// (machine#217), and a language with none stays text. Elsewhere `say` answers with an error and the reply stays text.
fn speaker() -> Arc<dyn Speaker> {
    #[cfg(windows)]
    return Arc::new(super::speaker_win::WinSpeaker);
    #[cfg(target_os = "macos")]
    return Arc::new(super::speaker_av::AvSpeaker::default());
    #[cfg(not(any(windows, target_os = "macos")))]
    Arc::new(super::speaker::SaySpeaker::default())
}

fn brain() -> Arc<dyn Brain> {
    Arc::new(TalkBrain)
}

/// `voice_converse_start` — begins a live conversation on `on_event`; returns its id. `lang` is `ar` / `en` / `auto`,
/// `dept`, `repo`, `sub` and `block` scope the hotwords and the brain (narrowest first). Every
/// department may talk, a private one too (owner, 2026-12-13): the turns go to kun's talk route. What is on screen goes
/// with them (machine#223): `screen` and the time (from `utc_offset_min`) always, the messages of `chat` only from a chat
/// that is not private in a department whose data may leave (`validation::chat_may_go`, run again on every push).
#[tauri::command]
#[allow(clippy::too_many_arguments)] // the IPC surface: one named argument per field the UI sends
pub(super) async fn voice_converse_start<R: Runtime>(
    app: AppHandle<R>,
    lang: Option<String>,
    dept: Option<String>,
    repo: Option<String>,
    sub: Option<String>,
    block: Option<String>,
    screen: Option<String>,
    chat: Option<Vec<ChatTurn>>,
    private_chat: Option<bool>,
    utc_offset_min: Option<i32>,
    on_event: Channel<ConverseEvent>,
) -> Result<u32, VoiceError> {
    let ready = prepare(lang.as_deref(), None, &scope_from(dept.as_deref(), repo.as_deref(), sub.as_deref(), block.as_deref()), false)?;
    // Either language may be spoken whatever the page's: both voices are paid for now (a voice's first sentence is cold,
    // about 2 s), while the person is still speaking. A language with no voice fails quietly there.
    #[cfg(target_os = "macos")]
    super::speaker_av::warm(None);
    #[cfg(windows)]
    super::speaker_win::warm(None);
    // And the connection to kun's talk route and both languages' briefs, for the same reason.
    let now = converse::io::NowNote::default();
    super::talk::warm(None, [dept.as_deref(), repo.as_deref(), sub.as_deref(), block.as_deref()], &now);
    // The department's class is read once, here, and kept for the life of the conversation.
    let class = class_for(dept.as_deref()).await;
    let look = Look::new(screen, utc_offset_min, class);
    let notes = converse::Notes::of(class, private_chat);
    if let Some(chat) = chat {
        look.push_chat(chat, private_chat);
    }
    let sink: converse::ConverseSink = Arc::new(move |e| {
        let _ = on_event.send(e);
    });
    let tell = sink.clone();
    Ok(SESSIONS.start(|id, active| {
        notice::check(lang.as_deref(), id, active.clone(), tell.clone());
        // kun runs as several instances, each slow on its first request: wake them now and while this conversation is open.
        super::talk::keep_awake(id, active.clone());
        let mut cfg = ConverseConfig::new(id, active, ready.hint, ready.hot_prompt);
        (cfg.dept, cfg.repo, cfg.sub, cfg.block, cfg.now) = (dept, repo, sub, block, now);
        (cfg.look, cfg.notes) = (look, notes);
        cfg.notes.who = super::actions_who::live_feed(private_chat, lang.as_deref(), id, cfg.session.active.clone(), tell);
        // The same pick `prepare` made above (no model named): the id goes in the turn log.
        cfg.model = super::model::Model::parse(None).ok().map(|m| m.id().to_owned());
        cfg.log = Some(Arc::new(super::turnlog::append));
        cfg.ack = true;
        // The speech gate: its model downloads in the background when missing and is picked up when it lands (`ear.rs`).
        #[cfg(feature = "voice")]
        super::ear::silero::fetch_missing();
        cfg.ear = super::ear::Slot::of(converse::gate(&cfg.session.vad));
        cfg.judge = super::turn_judge::app();
        // Computer use, when it is switched on (machine#340).
        crate::dive::warm(&app);
        cfg.doer = Some(Arc::new(super::doer::DiveDoer(app)));
        let handle = converse::spawn(cfg, ready.transcriber, brain(), speaker(), sink);
        CURRENT.set(id, handle.clone());
        handle.session()
    }))
}

/// `voice_converse_sound` — gives the open conversation the computer's own microphone and speaker when `voice.audio` says
/// so. `false`: the page opens its own, as before. Off the main thread: a headset takes a second or more to open.
#[tauri::command(async)]
pub(super) fn voice_converse_sound(session: u32) -> bool {
    if super::engine::load_config().audio != super::engine::AudioSetting::Native {
        return false;
    }
    let mut handle = None;
    CURRENT.with(session, |h| handle = Some(h.clone()));
    handle.is_some_and(|h| h.take_sound(super::sound::open))
}

/// `voice_converse_feed` — raw body: little-endian f32 mono samples; headers `x-session` and `x-rate`.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // tauri hands the request over by value
pub(super) fn voice_converse_feed(request: Request<'_>) -> Result<(), VoiceError> {
    if !matches!(request.body(), InvokeBody::Raw(_)) {
        return Err(VoiceError::Invalid("send raw PCM bytes"));
    }
    let (id, pcm) = feed_args(&request)?;
    CURRENT.with(id, |h| h.feed(pcm));
    Ok(())
}

/// `voice_converse_playback` — whether reply audio is audible now; speech over it is a barge-in only while `true`.
#[tauri::command]
pub(super) fn voice_converse_playback(session: u32, playing: bool) {
    CURRENT.with(session, |h| h.playing(playing));
}

/// `voice_converse_interrupt` — cancel the reply in flight.
#[tauri::command]
pub(super) fn voice_converse_interrupt(session: u32) {
    CURRENT.with(session, converse::ConverseHandle::interrupt);
}

/// `voice_converse_mute` — muted input is dropped before the VAD.
#[tauri::command]
pub(super) fn voice_converse_mute(session: u32, muted: bool) {
    CURRENT.with(session, |h| h.mute(muted));
}

/// `voice_converse_stop` — end the conversation; `Closed` follows.
#[tauri::command]
pub(super) fn voice_converse_stop(session: u32) {
    CURRENT.with(session, converse::ConverseHandle::stop);
}

/// `voice_converse_chat` — the chat on screen changed: replaces the conversation's snapshot of it, or clears it when the
/// chat is private (or its privacy is not said) or the department's data may not leave. A session that is not the open
/// conversation is ignored.
#[tauri::command]
pub(super) fn voice_converse_chat(session: u32, chat: Vec<ChatTurn>, private_chat: Option<bool>) {
    CURRENT.with(session, |h| h.chat(chat, private_chat));
}
