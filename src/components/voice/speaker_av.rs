//! Spoken replies rendered in-process by macOS's own speech engine (`AVSpeechSynthesizer`), the same voices as `say`
//! (machine#202). `say` starts a process and loads its voice for every sentence: 0.7 to 1.4 s before the first sound.
//! Here one long-lived thread owns the synthesizer and keeps the voices warm, and a sentence renders in about 50 ms.
//! The first sentence of a voice is cold (about 2 s), so a conversation warms its voices when it starts (`warm`).
//! The voice is the best installed one for the language (`tts::pick_voice`: quality first, so a Premium voice the person
//! downloaded wins over the compact ones), and every sentence ends with a 0.12 s pause that the renderer writes itself.
//! Any failure falls back to `say` (`SaySpeaker`), so a reply is never silenced by this path.
//!
//! The synthesizer hands its buffers over on the main dispatch queue, whatever thread asked. In the app the main thread
//! runs the window's event loop, which drains that queue; anywhere it does not (a test, the command line) no buffer comes,
//! the render times out once, and the engine is marked broken so every later sentence goes straight to `say`.
#![allow(unsafe_code, reason = "calls into AVFAudio through the objc2 bindings; each block is one call or reads one buffer")]

use std::{
    ptr::NonNull,
    sync::{
        Arc, Mutex, OnceLock,
        atomic::{AtomicBool, Ordering},
        mpsc::{Receiver, SyncSender, channel, sync_channel},
    },
    time::Duration,
};

use block2::RcBlock;
use objc2::rc::{Retained, autoreleasepool};
use objc2_avf_audio::{AVAudioBuffer, AVAudioCommonFormat, AVAudioPCMBuffer, AVSpeechSynthesisVoice, AVSpeechSynthesizer, AVSpeechUtterance};
use objc2_foundation::NSString;

use super::{
    converse::io::{Speaker, Speech},
    speaker::SaySpeaker,
    tts,
};

/// The longest one sentence may take to render before `say` is asked instead. A cold voice takes about 2 s.
const RENDER_LIMIT: Duration = Duration::from_secs(4);

/// The pause after every sentence, in seconds. `postUtteranceDelay` is honoured in rendered audio (checked: a 0.5 s delay
/// adds 0.5 s of silence to the buffers), so the voice makes it and nothing is padded here.
const SENTENCE_GAP: f64 = 0.12;

/// Set when a render timed out: the main queue is not being drained here, so this path cannot work in this process.
static BROKEN: AtomicBool = AtomicBool::new(false);

/// What the engine thread is asked.
enum Job {
    /// Render one sentence.
    Speak { text: String, lang: String, done: SyncSender<Result<Speech, String>> },
    /// The best quality among the usable voices of a language.
    Quality { lang: String, done: SyncSender<Option<i64>> },
}

/// An installed voice and its handle.
type Installed = Vec<(tts::VoiceInfo, Retained<AVSpeechSynthesisVoice>)>;

/// The engine thread's inbox, started on first use.
fn engine() -> &'static Mutex<std::sync::mpsc::Sender<Job>> {
    static ENGINE: OnceLock<Mutex<std::sync::mpsc::Sender<Job>>> = OnceLock::new();
    ENGINE.get_or_init(|| {
        let (tx, rx) = channel::<Job>();
        let _ = std::thread::Builder::new().name("kun-speech".into()).spawn(move || run(&rx));
        Mutex::new(tx)
    })
}

/// The engine thread: one synthesizer for the life of the app, one sentence at a time.
fn run(rx: &Receiver<Job>) {
    // SAFETY: a plain allocation of an AppKit-free class; it lives and is used on this thread only.
    let synth = unsafe { AVSpeechSynthesizer::new() };
    let mut voices: Option<Installed> = None;
    while let Ok(job) = rx.recv() {
        autoreleasepool(|_| {
            let list = voices.get_or_insert_with(installed);
            match job {
                Job::Speak { text, lang, done } => {
                    let _ = done.send(render(&synth, list, &text, &lang));
                }
                Job::Quality { lang, done } => {
                    let _ = done.send(quality_of(list, &lang));
                }
            }
        });
    }
}

/// The installed voices, with what `tts::pick_voice` ranks them by.
fn installed() -> Installed {
    // SAFETY: class methods and getters without preconditions.
    unsafe {
        AVSpeechSynthesisVoice::speechVoices()
            .iter()
            .map(|v| {
                let info = tts::VoiceInfo { id: v.identifier().to_string(), name: v.name().to_string(), locale: v.language().to_string(), quality: v.quality().0 as i64 };
                (info, v)
            })
            .collect()
    }
}

/// The voice a sentence of `lang` is rendered with, built from its identifier.
fn chosen(voices: &Installed, lang: &str) -> Option<Retained<AVSpeechSynthesisVoice>> {
    let infos: Vec<tts::VoiceInfo> = voices.iter().map(|(i, _)| i.clone()).collect();
    let id = tts::pick_voice(&infos, lang)?;
    // SAFETY: a class method taking a string.
    let built = unsafe { AVSpeechSynthesisVoice::voiceWithIdentifier(&NSString::from_str(&id)) };
    built.or_else(|| voices.iter().find(|(i, _)| i.id == id).map(|(_, v)| v.clone()))
}

/// The quality (1 compact, 2 enhanced, 3 premium) of the voice a reply in `lang` would use.
fn quality_of(voices: &Installed, lang: &str) -> Option<i64> {
    let infos: Vec<tts::VoiceInfo> = voices.iter().map(|(i, _)| i.clone()).collect();
    let id = tts::pick_voice(&infos, lang)?;
    infos.iter().find(|i| i.id == id).map(|i| i.quality)
}

/// Collected samples of one utterance, and whether its last (empty) buffer has come.
#[derive(Default)]
struct Take {
    pcm: Vec<i16>,
    rate: u32,
    failed: Option<String>,
}

fn render(synth: &AVSpeechSynthesizer, voices: &Installed, text: &str, lang: &str) -> Result<Speech, String> {
    let said = tts::clean_for_speech(text);
    if said.is_empty() {
        return Ok(Speech { pcm: Vec::new(), sample_rate: 22_050 });
    }
    let voice = chosen(voices, lang);
    let take = Arc::new(Mutex::new(Take::default()));
    let (end_tx, end_rx) = sync_channel::<()>(1);
    let sink = Arc::clone(&take);
    // Called by the synthesizer on its own queue, once per buffer; an empty buffer ends the utterance.
    let block = RcBlock::new(move |buffer: NonNull<AVAudioBuffer>| {
        // SAFETY: the synthesizer hands a live buffer for the length of the call; a PCM buffer is the only kind it writes.
        let buffer = unsafe { buffer.as_ref() };
        let Some(pcm) = buffer.downcast_ref::<AVAudioPCMBuffer>() else { return };
        let Ok(mut take) = sink.lock() else { return };
        // SAFETY: getters on a live buffer; the channel pointers are valid for `frameLength` frames.
        unsafe {
            let frames = pcm.frameLength() as usize;
            if frames == 0 {
                let _ = end_tx.try_send(());
                return;
            }
            let format = pcm.format();
            #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // a sample rate is a small positive number
            {
                take.rate = format.sampleRate() as u32;
            }
            let common = format.commonFormat();
            if common == AVAudioCommonFormat::PCMFormatFloat32 {
                let data = pcm.floatChannelData();
                if data.is_null() {
                    take.failed = Some("speech: no float data".into());
                    return;
                }
                let first = std::slice::from_raw_parts((*data).as_ptr(), frames);
                #[allow(clippy::cast_possible_truncation)] // clamped to the i16 range first
                take.pcm.extend(first.iter().map(|s| (s.clamp(-1.0, 1.0) * f32::from(i16::MAX)) as i16));
            } else if common == AVAudioCommonFormat::PCMFormatInt16 {
                let data = pcm.int16ChannelData();
                if data.is_null() {
                    take.failed = Some("speech: no int16 data".into());
                    return;
                }
                take.pcm.extend_from_slice(std::slice::from_raw_parts((*data).as_ptr(), frames));
            } else {
                take.failed = Some(format!("speech: unexpected sample format {}", common.0));
            }
        }
    });
    // SAFETY: the utterance and voice are live objects; the block is retained by the synthesizer for the utterance.
    unsafe {
        let utterance = AVSpeechUtterance::speechUtteranceWithString(&NSString::from_str(&said));
        utterance.setVoice(voice.as_deref());
        utterance.setPostUtteranceDelay(SENTENCE_GAP);
        synth.writeUtterance_toBufferCallback(&utterance, RcBlock::as_ptr(&block));
    }
    if end_rx.recv_timeout(RENDER_LIMIT).is_err() {
        BROKEN.store(true, Ordering::Release);
        return Err("speech: the voice did not finish in time; using say from now on".into());
    }
    let mut take = take.lock().map_err(|_| "speech: lock".to_owned())?;
    if let Some(why) = take.failed.take() {
        return Err(why);
    }
    if take.pcm.is_empty() || take.rate == 0 {
        return Err("speech: the voice gave no audio".into());
    }
    Ok(Speech { pcm: std::mem::take(&mut take.pcm), sample_rate: take.rate })
}

/// Renders one sentence on the engine thread, blocking the caller.
fn speak_av(text: &str, lang: &str) -> Result<Speech, String> {
    if BROKEN.load(Ordering::Acquire) {
        return Err("speech: the in-process voice is off in this process".into());
    }
    let (done, wait) = sync_channel(1);
    engine()
        .lock()
        .map_err(|_| "speech: engine lock".to_owned())?
        .send(Job::Speak { text: text.to_owned(), lang: lang.to_owned(), done })
        .map_err(|_| "speech: the engine stopped".to_owned())?;
    wait.recv_timeout(RENDER_LIMIT + Duration::from_secs(2)).map_err(|_| "speech: no answer from the engine".to_owned())?
}

/// The best voice quality installed for `lang` (1 compact, 2 enhanced, 3 premium), asked of the engine thread. It waits
/// behind the sentences already queued, so call it off the caller's thread. `None` when no voice of the language exists
/// or the engine is not there.
pub(super) fn best_quality(lang: &str) -> Option<i64> {
    if BROKEN.load(Ordering::Acquire) {
        return None;
    }
    let (done, wait) = sync_channel(1);
    engine().lock().ok()?.send(Job::Quality { lang: lang.to_owned(), done }).ok()?;
    wait.recv_timeout(RENDER_LIMIT * 4).ok()?
}

/// Pays the cold start of each language's voice in the background, before the first reply needs it.
pub(super) fn warm(lang: Option<&str>) {
    let langs: Vec<&str> = match lang {
        Some(l @ ("ar" | "en")) => vec![l],
        _ => vec!["en", "ar"],
    };
    let jobs: Vec<(String, String)> = langs.into_iter().map(|l| (if l == "ar" { "نعم" } else { "Yes" }.to_owned(), l.to_owned())).collect();
    let _ = std::thread::Builder::new().name("kun-speech-warm".into()).spawn(move || {
        for (text, lang) in jobs {
            let _ = speak_av(&text, &lang);
        }
    });
}

/// The in-process voice, with `say` behind it.
#[derive(Default)]
pub(super) struct AvSpeaker {
    say: SaySpeaker,
}

impl Speaker for AvSpeaker {
    fn speak(&self, sentence: &str, lang: &str) -> Result<Speech, String> {
        match speak_av(sentence, lang) {
            Ok(speech) => Ok(speech),
            Err(why) => {
                tracing::debug!("{why}; speaking with say");
                // `say` does not end a sentence with the pause the in-process voice makes.
                let mut speech = self.say.speak(sentence, lang)?;
                super::speaker::pad_silence(&mut speech, SENTENCE_GAP);
                Ok(speech)
            }
        }
    }
}

#[cfg(test)]
#[path = "speaker_av_test.rs"]
mod tests;
