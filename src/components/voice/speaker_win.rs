//! Spoken replies rendered in-process by the voices installed on Windows (machine#217): `WinRT` `SpeechSynthesizer` writes each
//! sentence as a WAV in memory, `speaker::parse_wav` reads it (16-bit PCM), and the pause between sentences is padded on.
//! In-process was the owner's decision (14 Dec): the installed Windows voices, no bundled model, no cloud voice, and no
//! PowerShell started for every sentence. As far as we know Windows keeps Narrator's "Natural" voices to itself, so an app
//! gets the `OneCore` voices (David, Zira and Mark for English; Naayf and Hoda for Arabic). The voice the person chose in
//! Settings wins for its language (`tts::win_voice`), and a language with no installed voice is refused: a voice of another
//! language never reads the sentence, and the page shows the reply as text.
//!
//! One long-lived thread (`kun-speech`) owns the synthesizer, like the Mac's. The `WinRT` call cannot time out, so the caller
//! waits `RENDER_LIMIT` for the answer. On a timeout `STUCK` is set and every sentence fails at once, so a reply is not held
//! behind a hung engine. The engine thread clears `STUCK` each time it finishes a job, so a render that was only slow brings
//! the voice back, and an engine that is truly hung stays off. The installed voices are read on first use and again when a
//! conversation starts (`warm`), so a voice the person just added works without restarting the app.

use std::{
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicBool, Ordering},
        mpsc::{Receiver, Sender, SyncSender, channel, sync_channel},
    },
    time::Duration,
};

use windows::{
    Media::SpeechSynthesis::{SpeechAppendedSilence, SpeechSynthesizer, VoiceInformation},
    Storage::Streams::DataReader,
    core::HSTRING,
};

use super::{
    converse::io::{Speaker, Speech},
    speaker, tts,
};

/// The longest one sentence may take to render before the caller gives up. A slow laptop and a cold voice take a few seconds.
#[cfg(not(test))]
const RENDER_LIMIT: Duration = Duration::from_secs(8);
/// The tests ask whether the voice renders, not how fast: a busy CI computer has taken longer than a person would wait.
#[cfg(test)]
const RENDER_LIMIT: Duration = Duration::from_secs(60);

/// The pause after every sentence, in seconds, padded on here (the same as on the Mac).
const SENTENCE_GAP: f64 = 0.12;

/// Set when a render timed out and the engine has not finished a job since: speaking fails at once while it is set.
static STUCK: AtomicBool = AtomicBool::new(false);

/// What the engine thread is asked.
enum Job {
    /// Render one sentence, already cleaned for speech and not empty.
    Speak { text: String, lang: String, done: SyncSender<Result<Speech, String>> },
    /// Whether a voice of a language is installed.
    Has { lang: String, done: SyncSender<bool> },
    /// Read the installed voices again.
    Refresh,
}

/// An installed voice and its handle.
type Installed = Vec<(tts::VoiceInfo, VoiceInformation)>;

/// The engine thread's inbox, started on first use.
fn engine() -> &'static Mutex<Sender<Job>> {
    static ENGINE: OnceLock<Mutex<Sender<Job>>> = OnceLock::new();
    ENGINE.get_or_init(|| {
        let (tx, rx) = channel::<Job>();
        let _ = std::thread::Builder::new().name("kun-speech".into()).spawn(move || run(&rx));
        Mutex::new(tx)
    })
}

/// The engine thread: one synthesizer for the life of the app, one job at a time.
fn run(rx: &Receiver<Job>) {
    let synth = SpeechSynthesizer::new().map_err(|e| format!("speech: {e}")).inspect(|s| {
        // As little trailing silence as the engine allows. An old Windows may refuse the option: the pause is then longer.
        let _ = s.Options().and_then(|o| o.SetAppendedSilence(SpeechAppendedSilence::Min));
    });
    if let Err(why) = &synth {
        tracing::debug!("{why}");
    }
    let mut voices: Option<Installed> = None;
    while let Ok(job) = rx.recv() {
        match job {
            Job::Refresh => voices = Some(installed()),
            Job::Has { lang, done } => {
                let list = voices.get_or_insert_with(installed);
                let _ = done.send(has(list, &lang));
            }
            Job::Speak { text, lang, done } => {
                let list = voices.get_or_insert_with(installed);
                let _ = done.send(synth.as_ref().map_err(Clone::clone).and_then(|s| render(s, list, &text, &lang)));
            }
        }
        STUCK.store(false, Ordering::Release);
    }
}

/// The installed voices, each with what `tts::pick_voice` ranks it by. An empty list when Windows gives none.
fn installed() -> Installed {
    read_voices().unwrap_or_else(|e| {
        tracing::debug!("speech: the voice list: {e}");
        Vec::new()
    })
}

fn read_voices() -> windows::core::Result<Installed> {
    let default = SpeechSynthesizer::DefaultVoice().and_then(|v| v.Id()).ok().map(|s| s.to_string());
    let mut out = Vec::new();
    for voice in SpeechSynthesizer::AllVoices()? {
        if let Ok(info) = describe(&voice, default.as_deref()) {
            out.push((info, voice));
        }
    }
    Ok(out)
}

fn describe(voice: &VoiceInformation, default: Option<&str>) -> windows::core::Result<tts::VoiceInfo> {
    let id = voice.Id()?.to_string();
    let is_default = default == Some(id.as_str());
    Ok(tts::win_voice(&id, &voice.DisplayName()?.to_string(), &voice.Language()?.to_string(), is_default))
}

/// The installed voices as the picker sees them, read without the engine thread.
#[cfg(test)]
pub(super) fn voice_infos() -> Vec<tts::VoiceInfo> {
    installed().into_iter().map(|(info, _)| info).collect()
}

/// The voice a sentence of `lang` is rendered with, if one is installed.
fn chosen<'a>(voices: &'a Installed, lang: &str) -> Option<&'a VoiceInformation> {
    let infos: Vec<tts::VoiceInfo> = voices.iter().map(|(i, _)| i.clone()).collect();
    let id = tts::pick_voice(&infos, lang)?;
    voices.iter().find(|(i, _)| i.id == id).map(|(_, v)| v)
}

fn has(voices: &Installed, lang: &str) -> bool {
    chosen(voices, lang).is_some()
}

/// Renders `said`, a sentence already cleaned for speech and not empty.
fn render(synth: &SpeechSynthesizer, voices: &Installed, said: &str, lang: &str) -> Result<Speech, String> {
    // Never a voice of another language: it would read the sentence wrongly. The page shows the reply as text.
    let voice = chosen(voices, lang).ok_or_else(|| format!("speech: no {lang} voice is installed on this computer"))?;
    let bytes = wav_of(synth, voice, said).map_err(|e| format!("speech: {e}"))?;
    let mut speech = speaker::parse_wav(&bytes).map_err(|e| format!("speech: {e}"))?;
    speaker::pad_silence(&mut speech, SENTENCE_GAP);
    Ok(speech)
}

/// One sentence as the bytes of a WAV file.
fn wav_of(synth: &SpeechSynthesizer, voice: &VoiceInformation, text: &str) -> windows::core::Result<Vec<u8>> {
    synth.SetVoice(voice)?;
    let stream = synth.SynthesizeTextToStreamAsync(&HSTRING::from(text))?.join()?;
    let size = u32::try_from(stream.Size()?).unwrap_or(u32::MAX);
    let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0)?)?;
    // Read what was loaded, not what was asked for: reading past it is an error.
    let loaded = reader.LoadAsync(size)?.join()?;
    let mut bytes = vec![0u8; loaded as usize];
    reader.ReadBytes(&mut bytes)?;
    Ok(bytes)
}

/// Renders one sentence on the engine thread, blocking the caller for at most `RENDER_LIMIT`.
fn speak_win(text: &str, lang: &str) -> Result<Speech, String> {
    // Nothing speakable (only code or a link) is not a job: it needs no engine and no voice.
    let said = tts::clean_for_speech(text);
    if said.is_empty() {
        return Ok(Speech { pcm: Vec::new(), sample_rate: 16_000 });
    }
    if STUCK.load(Ordering::Acquire) {
        return Err("speech: the Windows voice is not answering".into());
    }
    let (done, wait) = sync_channel(1);
    engine()
        .lock()
        .map_err(|_| "speech: engine lock".to_owned())?
        .send(Job::Speak { text: said, lang: lang.to_owned(), done })
        .map_err(|_| "speech: the engine stopped".to_owned())?;
    if let Ok(answer) = wait.recv_timeout(RENDER_LIMIT) {
        return answer;
    }
    STUCK.store(true, Ordering::Release);
    // The engine may have finished just before the flag was set: a job queued now clears it again when it is reached.
    if let Ok(tx) = engine().lock() {
        let _ = tx.send(Job::Refresh);
    }
    Err("speech: the voice did not finish in time".into())
}

/// Whether a voice of `lang` is installed, asked of the engine thread. It waits behind the sentences already queued, so call
/// it off the caller's thread. `None` when the engine does not answer.
pub(super) fn has_voice(lang: &str) -> Option<bool> {
    if STUCK.load(Ordering::Acquire) {
        return None;
    }
    let (done, wait) = sync_channel(1);
    engine().lock().ok()?.send(Job::Has { lang: lang.to_owned(), done }).ok()?;
    wait.recv_timeout(RENDER_LIMIT).ok()
}

/// Reads the installed voices again and pays the cold start of each language's voice in the background, before the first
/// reply needs it.
pub(super) fn warm(lang: Option<&str>) {
    if let Ok(tx) = engine().lock() {
        let _ = tx.send(Job::Refresh);
    }
    let langs: Vec<&str> = match lang {
        Some(l @ ("ar" | "en")) => vec![l],
        _ => vec!["en", "ar"],
    };
    let jobs: Vec<(String, String)> = langs.into_iter().map(|l| (if l == "ar" { "نعم" } else { "Yes" }.to_owned(), l.to_owned())).collect();
    let _ = std::thread::Builder::new().name("kun-speech-warm".into()).spawn(move || {
        for (text, lang) in jobs {
            let _ = speak_win(&text, &lang);
        }
    });
}

/// The in-process voice.
pub(super) struct WinSpeaker;

impl Speaker for WinSpeaker {
    fn speak(&self, sentence: &str, lang: &str) -> Result<Speech, String> {
        speak_win(sentence, lang)
    }
}

#[cfg(test)]
#[path = "speaker_win_test.rs"]
mod tests;
