//! The conversation hears which language is spoken: the reply follows the decoder, the early stream asks in the language of
//! its own decode, a voice that fails in one language leaves text, and the tap reuses an early decode only for the same
//! audio in the same language. Fakes only: no model, no clip.
#![allow(clippy::unnecessary_wraps)]
use std::{collections::VecDeque, time::Duration};

use super::*;
use crate::voice::engine::Tongue;

/// Decodes in the language it is told, and answers the language check from a script.
struct Hears {
    script: Mutex<VecDeque<Option<Tongue>>>,
    decodes: AtomicUsize,
}

impl Hears {
    fn new(script: Vec<Option<Tongue>>) -> Arc<Self> {
        Arc::new(Self { script: Mutex::new(script.into()), decodes: AtomicUsize::new(0) })
    }
}

impl Transcriber for Hears {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        self.decodes.fetch_add(1, Ordering::SeqCst);
        Ok(("a question".into(), job.lang.clone().unwrap_or_else(|| "en".into())))
    }

    fn detect(&self, _: &[f32]) -> Option<Tongue> {
        self.script.lock().unwrap().pop_front().flatten()
    }
}

fn ar() -> Option<Tongue> {
    Some(Tongue { ar: 0.9, en: 0.02 })
}

fn en() -> Option<Tongue> {
    Some(Tongue { ar: 0.02, en: 0.9 })
}

/// A voice that has none for one language.
struct Picky(&'static str);

impl Speaker for Picky {
    fn speak(&self, _: &str, lang: &str) -> Result<Speech, String> {
        if lang == self.0 { Err("no voice".into()) } else { Ok(Speech { pcm: vec![1, 2], sample_rate: 24_000 }) }
    }
}

/// A conversation on an English page, listening through `tr`.
fn rig_on(tr: Arc<Hears>, brain: Arc<FakeBrain>, speaker: Arc<dyn Speaker>, log: Option<TurnLog>, ack: bool) -> (ConverseHandle, Arc<Mutex<Vec<ConverseEvent>>>) {
    let events = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&events);
    let sink: ConverseSink = Arc::new(move |e| store.lock().unwrap().push(e));
    let mut cfg = ConverseConfig::new(1, Arc::new(AtomicU32::new(1)), Some("en".into()), String::new());
    (cfg.log, cfg.ack) = (log, ack);
    (spawn(cfg, tr, brain, speaker, sink), events)
}

fn speak(h: &ConverseHandle, pcm: &[f32]) {
    for c in pcm.chunks(1600) {
        h.feed(c.to_vec());
    }
}

fn wait_for(events: &Mutex<Vec<ConverseEvent>>, what: &str, f: impl Fn(&[ConverseEvent]) -> bool) -> Vec<ConverseEvent> {
    let end = Instant::now() + Duration::from_secs(10);
    loop {
        let seen = events.lock().unwrap().clone();
        if f(&seen) {
            return seen;
        }
        assert!(Instant::now() < end, "timed out waiting for {what}: {seen:?}");
        std::thread::sleep(Duration::from_millis(5));
    }
}

fn user_langs(e: &[ConverseEvent]) -> Vec<String> {
    e.iter().filter_map(|x| if let ConverseEvent::UserFinal { lang, .. } = x { Some(lang.clone()) } else { None }).collect()
}

/// 2 s of speech: past the 1.5 s mark, so its check runs while it is spoken.
fn long_utterance() -> Vec<f32> {
    [room(0.5), tone(2.0), room(1.2)].concat()
}

#[test]
fn a_turn_decoded_in_the_other_language_asks_the_brain_and_speaks_in_it_early_stream_included() {
    let brain = FakeBrain::says("Marhaba. ");
    let speaker = FakeSpeaker::new(false);
    let (h, events) = rig_on(Hears::new(vec![ar()]), brain.clone(), speaker.clone(), None, false);
    speak(&h, &long_utterance());
    let seen = wait_for(&events, "reply done", |e| done(e, 1));
    assert_eq!(user_langs(&seen), ["ar"], "the page is English, the person spoke Arabic");
    let asked = brain.seen.lock().unwrap().clone();
    assert!(!asked.is_empty() && asked.iter().all(|r| r.lang == "ar"), "{:?}", asked.iter().map(|r| &r.lang).collect::<Vec<_>>());
    assert_eq!(asked.len(), 1, "the early stream was adopted, not asked again");
    let said = speaker.said.lock().unwrap().clone();
    assert!(!said.is_empty() && said.iter().all(|(_, l)| l == "ar"), "{said:?}");
}

#[test]
fn an_early_stream_asks_in_the_language_of_its_own_decode_not_the_last_pieces() {
    let brain = FakeBrain::says("Ok. ");
    // The first, short piece confirms English; the second is long and heard as Arabic.
    let (h, events) = rig_on(Hears::new(vec![en(), ar()]), brain.clone(), FakeSpeaker::new(false), None, false);
    speak(&h, &utterance());
    wait_for(&events, "first reply", |e| done(e, 1));
    speak(&h, &long_utterance());
    let seen = wait_for(&events, "second reply", |e| done(e, 2));
    assert_eq!(user_langs(&seen), ["en", "ar"]);
    let langs: Vec<String> = brain.seen.lock().unwrap().iter().map(|r| r.lang.clone()).collect();
    assert_eq!(langs, ["en", "ar"], "the early request of turn 2 is not in the stale language of turn 1");
}

#[test]
fn a_turn_in_a_language_whose_voice_fails_still_shows_its_text_and_finishes() {
    let brain = FakeBrain::says("Marhaba. Kayf halak? ");
    let (h, events) = rig_on(Hears::new(vec![ar()]), brain, Arc::new(Picky("ar")), None, false);
    speak(&h, &long_utterance());
    let seen = wait_for(&events, "reply done", |e| done(e, 1));
    let words: String = seen.iter().filter_map(|e| if let ConverseEvent::ReplyDelta { text, .. } = e { Some(text.as_str()) } else { None }).collect();
    assert_eq!(words, "Marhaba. Kayf halak? ", "the text is shown");
    let errors = seen.iter().filter(|e| matches!(e, ConverseEvent::Error { .. })).count();
    assert_eq!(errors, 1, "the failure is said once");
    assert!(!seen.iter().any(|e| matches!(e, ConverseEvent::ReplyAudio { .. })), "no audio in that language");
}

#[test]
fn the_other_language_still_speaks_when_only_one_voice_is_missing() {
    let (h, events) = rig_on(Hears::new(vec![en()]), FakeBrain::says("Fine. "), Arc::new(Picky("ar")), None, false);
    speak(&h, &utterance());
    let seen = wait_for(&events, "reply done", |e| done(e, 1));
    assert!(seen.iter().any(|e| matches!(e, ConverseEvent::ReplyAudio { .. })));
    assert!(!seen.iter().any(|e| matches!(e, ConverseEvent::Error { .. })));
}

#[test]
fn the_turn_log_row_carries_the_language_spoken_and_the_page() {
    let rows = Arc::new(Mutex::new(Vec::<TurnRow>::new()));
    let store = Arc::clone(&rows);
    let log: TurnLog = Arc::new(move |row| store.lock().unwrap().push(row));
    let (h, events) = rig_on(Hears::new(vec![ar()]), FakeBrain::says("Marhaba. "), FakeSpeaker::new(false), Some(log), false);
    speak(&h, &long_utterance());
    wait_for(&events, "reply done", |e| done(e, 1));
    h.stop();
    let row = wait_rows(&rows, 1).remove(0);
    assert_eq!((row.lang.as_deref(), row.page.as_deref()), (Some("ar"), Some("en")));
}

#[test]
fn a_slow_reply_in_the_other_language_gets_its_acknowledgement_in_that_language() {
    let speaker = FakeSpeaker::new(false);
    // A brain that never answers: after 700 ms the ack is said, and it must be an Arabic one on this English page.
    let (h, events) = rig_on(Hears::new(vec![ar()]), FakeBrain::new(vec![], true), speaker.clone(), None, true);
    speak(&h, &long_utterance());
    wait_for(&events, "the ack audio", |e| e.iter().any(|x| matches!(x, ConverseEvent::ReplyAudio { turn: 1, seq: 0, .. })));
    let said = speaker.said.lock().unwrap().clone();
    assert!(said.iter().any(|(t, l)| l == "ar" && (t == "طيب." || t == "أيوه.")), "{said:?}");
}

// ───────────── the tap ─────────────

fn early_job(pcm: &[f32], lang: Option<&str>) -> Job {
    Job { pcm: pcm.to_vec(), draft: false, lang: lang.map(str::to_owned), detect: false, prompt: String::new(), early: Some(1), behind: Duration::ZERO }
}

fn final_job(pcm: &[f32], lang: Option<&str>) -> Job {
    Job { early: None, ..early_job(pcm, lang) }
}

#[test]
fn the_early_decode_answers_the_close_only_for_the_same_audio_in_the_same_language() {
    let audio = tone(1.0);
    let inner = Hears::new(vec![]);
    let tap = LangTap::new(inner.clone(), None);
    tap.transcribe(&early_job(&audio, Some("en"))).unwrap();
    assert_eq!(inner.decodes.load(Ordering::SeqCst), 1);
    let again = tap.transcribe(&final_job(&audio, Some("en"))).unwrap();
    assert_eq!((inner.decodes.load(Ordering::SeqCst), again.1.as_str()), (1, "en"), "same audio, same language: from the cache");
    tap.transcribe(&early_job(&audio, Some("en"))).unwrap();
    let other = tap.transcribe(&final_job(&audio, Some("ar"))).unwrap();
    assert_eq!((inner.decodes.load(Ordering::SeqCst), other.1.as_str()), (3, "ar"), "same audio, other language: decoded again");
    tap.transcribe(&early_job(&audio, Some("en"))).unwrap();
    tap.transcribe(&final_job(&tone(1.5), Some("en"))).unwrap();
    assert_eq!(inner.decodes.load(Ordering::SeqCst), 5, "other audio: decoded again");
}

/// Decodes early, and fails every final decode.
struct FailsAtTheClose;

impl Transcriber for FailsAtTheClose {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        if job.early.is_some() { Ok(("most of it".into(), job.lang.clone().unwrap_or_else(|| "en".into()))) } else { Err(VoiceError::Model("no decode".into())) }
    }
}

#[test]
fn a_final_decode_that_fails_falls_back_to_the_early_decode_of_the_piece_in_the_same_language() {
    let tap = LangTap::new(Arc::new(FailsAtTheClose), None);
    tap.transcribe(&early_job(&tone(1.0), Some("en"))).unwrap();
    let got = tap.transcribe(&final_job(&tone(1.5), Some("en"))).expect("the early words stand in");
    assert_eq!(got, ("most of it".to_owned(), "en".to_owned()));
    assert_eq!(tap.next_piece().map(|p| (p.n, p.lang)), Some((0, Some("en".to_owned()))), "the piece is numbered and carries its language");
    // Nothing early for this piece: the failure is the answer.
    assert!(tap.transcribe(&final_job(&tone(1.2), Some("en"))).is_err());
    // An early decode in another language is no stand-in.
    tap.transcribe(&early_job(&tone(1.0), Some("ar"))).unwrap();
    assert!(tap.transcribe(&final_job(&tone(1.5), Some("en"))).is_err());
}

#[test]
fn the_tap_pairs_each_piece_with_the_language_it_was_decoded_in() {
    let tap = LangTap::new(Hears::new(vec![]), None);
    tap.transcribe(&final_job(&tone(1.0), Some("en"))).unwrap();
    tap.transcribe(&final_job(&tone(1.1), Some("ar"))).unwrap();
    let pieces: Vec<_> = std::iter::from_fn(|| tap.next_piece()).map(|p| (p.n, p.lang)).collect();
    assert_eq!(pieces, [(0, Some("en".to_owned())), (1, Some("ar".to_owned()))]);
}

/// Decodes slowly.
struct Slow;

impl Transcriber for Slow {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        std::thread::sleep(Duration::from_millis(40));
        Ok(("words".into(), job.lang.clone().unwrap_or_else(|| "en".into())))
    }
}

#[test]
fn a_piece_carries_how_far_behind_its_job_was_and_how_long_its_final_decode_took() {
    let tap = LangTap::new(Arc::new(Slow), None);
    let behind = Job { behind: Duration::from_millis(700), ..final_job(&tone(1.0), Some("en")) };
    tap.transcribe(&behind).unwrap();
    let p = tap.next_piece().unwrap();
    assert_eq!(p.lag, 700);
    assert!((40..1_000).contains(&p.decode), "{}", p.decode);
    // The early decode answered the close: nothing was decoded for it.
    tap.transcribe(&early_job(&tone(1.0), Some("en"))).unwrap();
    tap.transcribe(&Job { behind: Duration::from_millis(5), ..final_job(&tone(1.0), Some("en")) }).unwrap();
    let p = tap.next_piece().unwrap();
    assert_eq!((p.lag, p.decode), (5, 0));
    // The turn says what the listener did first; the next one starts clean.
    assert!(p.before.0.is_some_and(|ms| ms >= 40), "{:?}", p.before);
    tap.transcribe(&final_job(&tone(2.0), Some("en"))).unwrap();
    assert_eq!(tap.next_piece().unwrap().before, (None, None));
}
