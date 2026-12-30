#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss)]
use std::{
    f32::consts::TAU,
    sync::{
        Mutex,
        atomic::{AtomicU32, AtomicUsize},
    },
    time::{Duration, Instant},
};

use base64::Engine as _;

use super::{
    super::{
        session::{Job, Transcriber},
        types::{ReplySource, VoiceError},
    },
    io::BrainRequest,
    split::Splitter,
    *,
};

pub(super) fn tone(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| 0.3 * (TAU * 440.0 * i as f32 / 16_000.0).sin()).collect()
}

pub(super) fn room(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| 0.0015 * ((i % 7) as f32 - 3.0) / 3.0).collect()
}

/// A sound loud enough to open a piece, in which the fake speech model finds no words.
fn mumble(secs: f32) -> Vec<f32> {
    tone(secs).into_iter().map(|s| s * 0.5).collect()
}

/// One spoken sentence of the person: a pause, speech, then silence longer than the 500 ms hangover.
pub(super) fn utterance() -> Vec<f32> {
    [room(0.5), tone(1.0), room(1.2)].concat()
}

// ───────────── fakes ─────────────

pub(super) struct FakeTr {
    n: AtomicUsize,
    lang: &'static str,
    /// Every non-draft decode asked of the model, early or not (an answer from the early cache never gets here).
    decodes: Mutex<Vec<Option<u64>>>,
}

impl FakeTr {
    fn new(lang: &'static str) -> Arc<Self> {
        Arc::new(Self { n: AtomicUsize::new(0), lang, decodes: Mutex::new(Vec::new()) })
    }
}

impl Transcriber for FakeTr {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        if job.draft {
            return Ok(("partial words".into(), self.lang.into()));
        }
        self.decodes.lock().unwrap().push(job.early);
        // A `mumble`: heard, but no words.
        if job.pcm.iter().fold(0.0_f32, |peak, s| peak.max(s.abs())) < 0.2 {
            return Ok((String::new(), self.lang.into()));
        }
        Ok((format!("question {}", self.n.fetch_add(1, Ordering::SeqCst) + 1), self.lang.into()))
    }
}

pub(super) struct FakeBrain {
    script: Vec<BrainEvent>,
    /// First say what was asked, so a test can tell whose words reached the page.
    echo: bool,
    /// After the script, wait until the turn is cancelled.
    hang: bool,
    pub(super) seen: Mutex<Vec<BrainRequest>>,
    cancelled: AtomicUsize,
}

impl FakeBrain {
    pub(super) fn new(script: Vec<BrainEvent>, hang: bool) -> Arc<Self> {
        Arc::new(Self { script, echo: false, hang, seen: Mutex::new(Vec::new()), cancelled: AtomicUsize::new(0) })
    }
    /// Answers "Re <what was asked>." and, when `hang`, never ends by itself.
    fn echoes(hang: bool) -> Arc<Self> {
        Arc::new(Self { script: vec![BrainEvent::Done(ReplySource::Haiku)], echo: true, hang, seen: Mutex::new(Vec::new()), cancelled: AtomicUsize::new(0) })
    }
    pub(super) fn says(text: &str) -> Arc<Self> {
        Self::new(vec![BrainEvent::Delta(text.into()), BrainEvent::Done(ReplySource::Haiku)], false)
    }
}

impl FakeBrain {
    /// Whether a run saw its cancel. The run counts it on its own thread a moment after the flag goes up.
    fn was_cancelled(&self) -> bool {
        let until = std::time::Instant::now() + Duration::from_secs(5);
        while self.cancelled.load(Ordering::SeqCst) == 0 && std::time::Instant::now() < until {
            std::thread::sleep(Duration::from_millis(5));
        }
        self.cancelled.load(Ordering::SeqCst) > 0
    }
}

impl Brain for FakeBrain {
    fn run(&self, req: &BrainRequest, emit: &mut dyn FnMut(BrainEvent)) {
        self.seen.lock().unwrap().push(req.clone());
        if self.echo {
            emit(BrainEvent::Delta(format!("Re {}. ", req.text)));
        }
        for ev in &self.script {
            emit(ev.clone());
        }
        if self.hang {
            while !req.cancel.load(Ordering::Acquire) {
                std::thread::sleep(Duration::from_millis(5));
            }
            self.cancelled.fetch_add(1, Ordering::SeqCst);
        }
    }
}

pub(super) struct FakeSpeaker {
    fail: bool,
    pub(super) said: Mutex<Vec<(String, String)>>,
}

impl FakeSpeaker {
    pub(super) fn new(fail: bool) -> Arc<Self> {
        Arc::new(Self { fail, said: Mutex::new(Vec::new()) })
    }
}

impl Speaker for FakeSpeaker {
    fn speak(&self, sentence: &str, lang: &str) -> Result<Speech, String> {
        self.said.lock().unwrap().push((sentence.into(), lang.into()));
        if self.fail { Err("no voice".into()) } else { Ok(Speech { pcm: vec![1, -2, 3], sample_rate: 24_000 }) }
    }
}

pub(super) struct Rig {
    pub(super) h: ConverseHandle,
    events: Arc<Mutex<Vec<ConverseEvent>>>,
    pub(super) brain: Arc<FakeBrain>,
    pub(super) speaker: Arc<FakeSpeaker>,
    tr: Arc<FakeTr>,
}

pub(super) fn rig_with(brain: Arc<FakeBrain>, speaker: Arc<FakeSpeaker>, tweak: impl FnOnce(&mut ConverseConfig)) -> Rig {
    let events = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&events);
    let sink: ConverseSink = Arc::new(move |e| store.lock().unwrap().push(e));
    let mut cfg = ConverseConfig::new(1, Arc::new(AtomicU32::new(1)), Some("en".into()), String::new());
    cfg.session.interims = false;
    tweak(&mut cfg);
    let tr = FakeTr::new("en");
    let h = spawn(cfg, tr.clone(), brain.clone(), speaker.clone(), sink);
    Rig { h, events, brain, speaker, tr }
}

fn rig(brain: Arc<FakeBrain>) -> Rig {
    rig_with(brain, FakeSpeaker::new(false), |_| {})
}

impl Rig {
    pub(super) fn feed(&self, pcm: &[f32]) {
        for c in pcm.chunks(1600) {
            self.h.feed(c.to_vec());
        }
    }
    /// Everything but the level meter.
    pub(super) fn seen(&self) -> Vec<ConverseEvent> {
        self.events.lock().unwrap().iter().filter(|e| !matches!(e, ConverseEvent::Level { .. })).cloned().collect()
    }
    pub(super) fn wait(&self, what: &str, f: impl Fn(&[ConverseEvent]) -> bool) -> Vec<ConverseEvent> {
        let end = Instant::now() + Duration::from_secs(10);
        loop {
            let seen = self.seen();
            if f(&seen) {
                return seen;
            }
            assert!(Instant::now() < end, "timed out waiting for {what}: {seen:?}");
            std::thread::sleep(Duration::from_millis(5));
        }
    }
    pub(super) fn close(&self) -> Vec<ConverseEvent> {
        self.h.stop();
        self.wait("closed", |e| e.iter().any(|x| matches!(x, ConverseEvent::Closed { .. })))
    }
}

fn user_finals(e: &[ConverseEvent]) -> usize {
    e.iter().filter(|x| matches!(x, ConverseEvent::UserFinal { .. })).count()
}
pub(super) fn done(e: &[ConverseEvent], turn: u32) -> bool {
    e.iter().any(|x| matches!(x, ConverseEvent::ReplyDone { turn: t, .. } if *t == turn))
}
pub(super) fn barges(e: &[ConverseEvent]) -> Vec<u32> {
    e.iter().filter_map(|x| if let ConverseEvent::BargeIn { turn, .. } = x { Some(*turn) } else { None }).collect()
}

// ───────────── the turn ─────────────

#[test]
fn a_turn_runs_user_final_thinking_deltas_audio_in_order_then_done() {
    let r = rig(FakeBrain::new(
        vec![BrainEvent::Delta("Hello there. ".into()), BrainEvent::Delta("How are you?".into()), BrainEvent::Done(ReplySource::Haiku)],
        false,
    ));
    r.feed(&utterance());
    r.wait("reply done", |e| done(e, 1));
    let seen = r.close();
    assert!(matches!(&seen[0], ConverseEvent::UserFinal { turn: 1, text, lang, .. } if text == "question 1" && lang == "en"), "{seen:?}");
    assert!(matches!(seen[1], ConverseEvent::Thinking { turn: 1, .. }), "{seen:?}");
    assert!(matches!(seen[seen.len() - 2], ConverseEvent::ReplyDone { turn: 1, source: ReplySource::Haiku, .. }), "{seen:?}");
    assert!(matches!(seen[seen.len() - 1], ConverseEvent::Closed { .. }));
    let text: String = seen.iter().filter_map(|e| if let ConverseEvent::ReplyDelta { text, .. } = e { Some(text.as_str()) } else { None }).collect();
    assert_eq!(text, "Hello there. How are you?");
    let audio: Vec<(u32, u32, String)> = seen
        .iter()
        .filter_map(|e| if let ConverseEvent::ReplyAudio { seq, sample_rate, pcm, .. } = e { Some((*seq, *sample_rate, pcm.clone())) } else { None })
        .collect();
    // base64 of the little-endian i16 samples 1, -2, 3
    assert_eq!(audio, [(0, 24_000, "AQD+/wMA".to_owned()), (1, 24_000, "AQD+/wMA".to_owned())]);
    let said = r.speaker.said.lock().unwrap().clone();
    assert_eq!(said, [("Hello there.".to_owned(), "en".to_owned()), ("How are you?".to_owned(), "en".to_owned())]);
}

#[test]
fn turns_are_numbered_and_each_gets_its_own_reply() {
    let r = rig(FakeBrain::says("Fine."));
    r.feed(&utterance());
    r.wait("first reply", |e| done(e, 1));
    r.feed(&utterance());
    r.wait("second reply", |e| done(e, 2));
    let seen = r.close();
    let turns: Vec<u32> = seen.iter().filter_map(|e| if let ConverseEvent::UserFinal { turn, .. } = e { Some(*turn) } else { None }).collect();
    assert_eq!(turns, [1, 2]);
    assert!(seen.iter().any(|e| matches!(e, ConverseEvent::ReplyAudio { turn: 2, seq: 0, .. })), "seq restarts each turn");
}

#[test]
fn interims_come_from_the_session() {
    let r = rig_with(FakeBrain::says("Ok."), FakeSpeaker::new(false), |c| c.session.interims = true);
    r.feed(&utterance());
    r.wait("an interim", |e| e.iter().any(|x| matches!(x, ConverseEvent::Interim { text, .. } if text == "partial words")));
    r.wait("done", |e| done(e, 1));
    r.close();
}

#[test]
fn the_brain_gets_the_history_of_the_conversation() {
    let first = vec![ChatTurn { role: "user".into(), text: "earlier question".into() }, ChatTurn { role: "assistant".into(), text: "earlier answer".into() }];
    let r = rig_with(FakeBrain::says("Answer."), FakeSpeaker::new(false), |c| {
        c.history = first;
        c.dept = Some("tech".into());
        c.repo = Some("machine".into());
    });
    r.feed(&utterance());
    r.wait("first", |e| done(e, 1));
    r.feed(&utterance());
    r.wait("second", |e| done(e, 2));
    r.close();
    let seen = r.brain.seen.lock().unwrap().clone();
    assert_eq!(seen[0].history.len(), 2);
    assert_eq!((seen[0].dept.as_deref(), seen[0].repo.as_deref()), (Some("tech"), Some("machine")));
    let roles: Vec<(&str, &str)> = seen[1].history.iter().map(|t| (t.role.as_str(), t.text.as_str())).collect();
    assert_eq!(roles, [("user", "earlier question"), ("assistant", "earlier answer"), ("user", "question 1"), ("assistant", "Answer.")]);
    assert_eq!(seen[1].text, "question 2");
}

#[test]
fn a_brain_error_is_said_once_and_the_reply_ends_with_source_none() {
    let r = rig(FakeBrain::new(vec![BrainEvent::Error { code: "offline", msg: "down".into() }, BrainEvent::Error { code: "server", msg: "again".into() }, BrainEvent::Done(ReplySource::None)], false));
    r.feed(&utterance());
    let seen = r.wait("done", |e| done(e, 1));
    let errors = seen.iter().filter(|e| matches!(e, ConverseEvent::Error { .. })).count();
    assert_eq!(errors, 1);
    assert!(seen.iter().any(|e| matches!(e, ConverseEvent::ReplyDone { source: ReplySource::None, .. })));
    r.close();
}

#[test]
fn a_speaker_that_fails_leaves_text_and_one_error() {
    let r = rig_with(FakeBrain::says("One. Two."), FakeSpeaker::new(true), |_| {});
    r.feed(&utterance());
    let seen = r.wait("done", |e| done(e, 1));
    assert_eq!(seen.iter().filter(|e| matches!(e, ConverseEvent::Error { .. })).count(), 1);
    assert!(!seen.iter().any(|e| matches!(e, ConverseEvent::ReplyAudio { .. })));
    assert!(seen.iter().any(|e| matches!(e, ConverseEvent::ReplyDelta { .. })));
    r.close();
}

#[test]
fn a_handoff_is_passed_on() {
    let r = rig(FakeBrain::new(
        vec![BrainEvent::Delta("On it.".into()), BrainEvent::Handoff { dept: "tech".into(), text: "fix the build".into() }, BrainEvent::Done(ReplySource::Haiku)],
        false,
    ));
    r.feed(&utterance());
    let seen = r.wait("done", |e| done(e, 1));
    assert!(seen.iter().any(|e| matches!(e, ConverseEvent::HandedOff { dept, text, .. } if dept == "tech" && text == "fix the build")));
    r.close();
}

// ───────────── barge-in, interrupt, mute ─────────────

#[test]
fn speech_over_a_playing_reply_barges_in_and_cancels_the_brain() {
    let r = rig(FakeBrain::new(vec![BrainEvent::Delta("Sure. ".into())], true));
    r.feed(&utterance());
    r.wait("first audio", |e| e.iter().any(|x| matches!(x, ConverseEvent::ReplyAudio { .. })));
    r.h.playing(true);
    r.feed(&[tone(1.0), room(1.2)].concat());
    let seen = r.wait("the second turn", |e| user_finals(e) == 2);
    assert_eq!(barges(&seen), [1]);
    let at = |f: fn(&ConverseEvent) -> bool| seen.iter().position(f).unwrap();
    assert!(at(|e| matches!(e, ConverseEvent::BargeIn { .. })) < at(|e| matches!(e, ConverseEvent::UserFinal { turn: 2, .. })), "stop playback before the next turn starts");
    r.close();
    assert!(r.brain.was_cancelled(), "the first brain stream was cancelled");
}

#[test]
fn speech_while_nothing_plays_is_not_a_barge_in() {
    let r = rig(FakeBrain::says("Sure."));
    r.feed(&utterance());
    r.wait("first reply", |e| done(e, 1));
    // the page never said it is playing
    r.feed(&utterance());
    let seen = r.wait("the second turn", |e| user_finals(e) == 2);
    assert!(barges(&seen).is_empty(), "{seen:?}");
    r.close();
}

#[test]
fn playing_with_no_turn_yet_is_not_a_barge_in() {
    let r = rig(FakeBrain::says("Sure."));
    r.h.playing(true);
    r.feed(&utterance());
    let seen = r.wait("the first reply", |e| done(e, 1));
    assert!(barges(&seen).is_empty(), "{seen:?}");
    r.close();
}

#[test]
fn a_new_turn_over_a_running_reply_cancels_the_old_one() {
    let r = rig(FakeBrain::new(vec![BrainEvent::Delta("Well, ".into())], true));
    r.feed(&utterance());
    r.wait("first words", |e| e.iter().any(|x| matches!(x, ConverseEvent::ReplyDelta { .. })));
    r.feed(&utterance());
    let seen = r.wait("the second turn", |e| user_finals(e) == 2);
    assert_eq!(barges(&seen), [1]);
    assert!(!done(&seen, 1), "a cancelled reply never says done");
    r.close();
    assert!(r.brain.was_cancelled());
}

#[test]
fn interrupt_cancels_the_reply_in_flight() {
    let r = rig(FakeBrain::new(vec![BrainEvent::Delta("Well, ".into())], true));
    r.feed(&utterance());
    r.wait("first words", |e| e.iter().any(|x| matches!(x, ConverseEvent::ReplyDelta { .. })));
    r.h.interrupt();
    let seen = r.wait("barge in", |e| !barges(e).is_empty());
    assert_eq!(barges(&seen), [1]);
    let seen = r.close();
    assert!(!done(&seen, 1));
    assert!(r.brain.was_cancelled());
    assert_eq!(r.brain.cancelled.load(Ordering::SeqCst), 1);
}

#[test]
fn muted_input_never_reaches_the_listener() {
    let r = rig(FakeBrain::says("Sure."));
    r.h.mute(true);
    r.feed(&utterance());
    let seen = r.close();
    assert_eq!(user_finals(&seen), 0, "{seen:?}");
    assert!(r.brain.seen.lock().unwrap().is_empty());
}

#[test]
fn unmuting_listens_again() {
    let r = rig(FakeBrain::says("Sure."));
    r.h.mute(true);
    r.feed(&utterance());
    r.h.mute(false);
    r.feed(&utterance());
    r.wait("a turn", |e| done(e, 1));
    r.close();
    assert_eq!(r.brain.seen.lock().unwrap().len(), 1);
}

#[test]
fn a_cancelled_conversation_goes_quiet() {
    let r = rig(FakeBrain::says("Sure."));
    r.h.cancel();
    r.feed(&utterance());
    std::thread::sleep(Duration::from_millis(200));
    let seen = r.seen();
    assert_eq!(seen.len(), 0, "{seen:?}");
}

#[test]
fn a_stale_conversation_is_mute() {
    let active = Arc::new(AtomicU32::new(1));
    let events = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&events);
    let sink: ConverseSink = Arc::new(move |e| store.lock().unwrap().push(e));
    let mut cfg = ConverseConfig::new(1, Arc::clone(&active), Some("en".into()), String::new());
    cfg.session.interims = false;
    let h = spawn(cfg, FakeTr::new("en"), FakeBrain::says("x"), FakeSpeaker::new(false), sink);
    active.store(2, Ordering::SeqCst);
    for c in utterance().chunks(1600) {
        h.feed(c.to_vec());
    }
    std::thread::sleep(Duration::from_millis(200));
    assert!(events.lock().unwrap().is_empty());
}

// ───────────── the sentence splitter ─────────────

fn split_all(parts: &[&str]) -> Vec<String> {
    let mut s = Splitter::default();
    let mut out: Vec<String> = parts.iter().flat_map(|p| s.push(p)).collect();
    out.extend(s.finish());
    out
}

#[test]
fn sentences_end_at_terminators_followed_by_a_space() {
    assert_eq!(split_all(&["Hello. How ", "are you? Fine!"]), ["Hello.", "How are you?", "Fine!"]);
    assert_eq!(split_all(&["One", ". Two"]), ["One.", "Two"]);
}

#[test]
fn a_terminator_inside_a_word_or_number_does_not_split() {
    assert_eq!(split_all(&["It costs 3.5 dollars. Ok"]), ["It costs 3.5 dollars.", "Ok"]);
    assert_eq!(split_all(&["See kun.databayt.org now."]), ["See kun.databayt.org now."]);
}

#[test]
fn a_run_of_terminators_stays_with_its_sentence() {
    assert_eq!(split_all(&["Really?! Yes... fine."]), ["Really?!", "Yes...", "fine."]);
}

#[test]
fn arabic_terminators_split_too() {
    assert_eq!(split_all(&["كيف حالك؟ أنا بخير. ", "شكرا ۔ والى اللقاء… نراك"]), ["كيف حالك؟", "أنا بخير.", "شكرا ۔", "والى اللقاء…", "نراك"]);
}

#[test]
fn a_terminator_at_the_end_waits_for_the_next_delta() {
    let mut s = Splitter::default();
    assert_eq!(s.push("Hello.").len(), 0);
    assert_eq!(s.push(" World"), ["Hello."]);
    assert_eq!(s.finish().as_deref(), Some("World"));
    assert_eq!(s.finish(), None);
}

#[test]
fn a_long_clause_is_cut_at_its_last_comma() {
    let long = format!("{}, and then it goes on without a stop", "word ".repeat(26).trim_end());
    assert!(long.chars().count() >= split::CLAUSE_AT);
    let got = split_all(&[&long]);
    assert_eq!(got.len(), 2, "{got:?}");
    assert!(got[0].ends_with("word,") && got[1] == "and then it goes on without a stop", "{got:?}");
    let ar = format!("{}، ثم يستمر الكلام بلا توقف", "كلمة ".repeat(30).trim_end());
    let got = split_all(&[&ar]);
    assert_eq!(got.len(), 2, "{got:?}");
    assert!(got[0].ends_with("كلمة،"), "{got:?}");
}

#[test]
fn a_short_text_with_a_comma_is_not_cut() {
    assert_eq!(split_all(&["Well, yes, of course"]), ["Well, yes, of course"]);
}

#[test]
fn the_script_decides_the_language_when_nothing_else_does() {
    assert_eq!(script_lang("مرحبا بك"), "ar");
    assert_eq!(script_lang("hello there"), "en");
    assert_eq!(script_lang("open the مشروع"), "en");
}

// ───────────── the turn log ─────────────

fn logging_rig(brain: Arc<FakeBrain>) -> (Rig, Arc<Mutex<Vec<TurnRow>>>) {
    let rows = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&rows);
    let r = rig_with(brain, FakeSpeaker::new(false), move |cfg| cfg.log = Some(Arc::new(move |row| store.lock().unwrap().push(row))));
    (r, rows)
}

fn wait_rows(rows: &Mutex<Vec<TurnRow>>, n: usize) -> Vec<TurnRow> {
    let end = Instant::now() + Duration::from_secs(10);
    loop {
        let got = rows.lock().unwrap().clone();
        if got.len() >= n {
            return got;
        }
        assert!(Instant::now() < end, "timed out waiting for {n} turn rows: {got:?}");
        std::thread::sleep(Duration::from_millis(5));
    }
}

#[test]
fn a_full_turn_leaves_one_row_of_numbers_and_no_words() {
    let (r, rows) = logging_rig(FakeBrain::says("Hello there. "));
    r.feed(&utterance());
    r.wait("reply done", |e| done(e, 1));
    r.h.playing(true);
    r.h.playing(false);
    let got = wait_rows(&rows, 1);
    r.close();
    assert_eq!(rows.lock().unwrap().len(), 1, "one turn, one row");
    let row = &got[0];
    assert_eq!(row.mode, super::super::turnlog::TurnMode::Converse);
    assert_eq!(row.lang.as_deref(), Some("en"));
    let m = &row.ms;
    assert_eq!(m.endpoint, Some(500));
    for (name, v) in [
        ("transcript", m.transcript),
        ("first_token", m.first_token),
        ("first_sentence", m.first_sentence),
        ("audio_ready", m.audio_ready),
        ("first_audio", m.first_audio),
        ("audio_end", m.audio_end),
    ] {
        assert!(v.is_some(), "{name} missing: {row:?}");
    }
    let json = serde_json::to_string(row).unwrap();
    assert!(!json.contains("question") && !json.contains("Hello"), "words leaked into the log: {json}");
}

#[test]
fn a_barge_in_leaves_a_row_with_interrupt_and_interrupt_stop() {
    let (r, rows) = logging_rig(FakeBrain::new(vec![BrainEvent::Delta("Sure. ".into())], true));
    r.feed(&utterance());
    r.wait("first audio", |e| e.iter().any(|x| matches!(x, ConverseEvent::ReplyAudio { .. })));
    r.h.playing(true);
    r.feed(&[tone(1.0), room(1.2)].concat());
    r.h.playing(false);
    let got = wait_rows(&rows, 1);
    let m = &got[0].ms;
    assert!(m.interrupt.is_some() && m.interrupt_stop.is_some(), "{m:?}");
    assert_eq!(m.audio_end, None);
    // The speech that cut the reply is the next turn, and it still finds its own piece.
    r.wait("turn 2", |e| user_finals(e) == 2);
    r.close();
    let got = rows.lock().unwrap().clone();
    assert_eq!(got.len(), 2, "{got:?}");
    assert!(!got[1].forced, "turn 2 lost its piece: {got:?}");
    assert_eq!(got[1].ms.endpoint, Some(500));
}

#[test]
fn a_piece_with_no_words_does_not_shift_the_next_turns_clock() {
    let (r, rows) = logging_rig(FakeBrain::says("Hello there. "));
    r.feed(&[room(0.5), mumble(1.0), room(1.2)].concat());
    // Real time passes between the two pieces: paired with the wrong one, the transcript would look this much later.
    std::thread::sleep(Duration::from_millis(1_500));
    r.feed(&utterance());
    r.wait("reply done", |e| done(e, 1));
    assert_eq!(user_finals(&r.close()), 1, "the mumble is not a turn");
    let got = rows.lock().unwrap().clone();
    assert_eq!(got.len(), 1, "{got:?}");
    assert!(!got[0].forced, "{got:?}");
    assert_eq!(got[0].ms.endpoint, Some(500));
    let transcript = got[0].ms.transcript.unwrap();
    assert!((500..1_500).contains(&transcript), "the turn was timed from the mumble's piece: {transcript} ms");
}

#[cfg(test)]
#[path = "converse_early_test.rs"]
mod early;

#[cfg(test)]
#[path = "converse_ack_rig_test.rs"]
mod ack_rig;

#[cfg(test)]
#[path = "converse_hold_rig_test.rs"]
mod hold_rig;

#[cfg(test)]
#[path = "converse_join_rig_test.rs"]
mod join_rig;

#[cfg(test)]
#[path = "converse_floor_rig_test.rs"]
mod floor_rig;

#[cfg(test)]
#[path = "converse_sound_test.rs"]
mod sound_rig;
#[path = "converse_ear_rig_test.rs"]
mod ear_rig;

#[cfg(test)]
#[path = "converse_who_rig_test.rs"]
mod who_rig;

// ───────────── why a turn failed (machine#216) ─────────────

#[test]
fn a_failed_turn_logs_its_code_and_the_page_still_gets_only_the_message() {
    let (r, rows) = logging_rig(FakeBrain::new(vec![BrainEvent::Error { code: "cap", msg: "limit reached".into() }, BrainEvent::Done(ReplySource::None)], false));
    r.feed(&utterance());
    let seen = r.wait("done", |e| done(e, 1));
    let got = wait_rows(&rows, 1);
    r.close();
    assert_eq!(got[0].why.as_deref(), Some("cap"));
    assert!(seen.iter().any(|e| matches!(e, ConverseEvent::Error { msg, .. } if msg == "limit reached")), "{seen:?}");
    assert!(!serde_json::to_string(&got[0]).unwrap().contains("limit reached"), "the message is not logged");
}

#[test]
fn only_the_first_code_of_a_turn_is_kept() {
    let (r, rows) = logging_rig(FakeBrain::new(
        vec![BrainEvent::Error { code: "offline", msg: "a".into() }, BrainEvent::Error { code: "server", msg: "b".into() }, BrainEvent::Done(ReplySource::None)],
        false,
    ));
    r.feed(&utterance());
    r.wait("done", |e| done(e, 1));
    let got = wait_rows(&rows, 1);
    r.close();
    assert_eq!(got[0].why.as_deref(), Some("offline"));
}

#[test]
fn a_good_turn_has_no_code() {
    let (r, rows) = logging_rig(FakeBrain::says("Fine."));
    r.feed(&utterance());
    r.wait("done", |e| done(e, 1));
    r.h.playing(true);
    r.h.playing(false);
    let got = wait_rows(&rows, 1);
    r.close();
    assert_eq!(got[0].why, None);
}

// ───────────── the dead-mic notice while a reply plays (machine#216) ─────────────

fn levels(r: &Rig) -> usize {
    r.events.lock().unwrap().iter().filter(|e| matches!(e, ConverseEvent::Level { .. })).count()
}

fn wait_levels(r: &Rig, n: usize) {
    let end = Instant::now() + Duration::from_secs(10);
    while levels(r) < n {
        assert!(Instant::now() < end, "timed out waiting for {n} levels");
        std::thread::sleep(Duration::from_millis(5));
    }
}

fn silent_inputs(e: &[ConverseEvent]) -> usize {
    e.iter().filter(|x| matches!(x, ConverseEvent::SilentInput { .. })).count()
}

#[test]
fn a_dead_mic_while_a_reply_plays_is_told_when_playback_ends() {
    let r = rig(FakeBrain::says("Sure."));
    r.h.playing(true);
    // 3 s of dead input is 120 frames, so 60 levels; the notice came at frame 80, before the last of them
    r.feed(&vec![0.0; 16_000 * 3]);
    wait_levels(&r, 60);
    assert_eq!(silent_inputs(&r.seen()), 0, "held while the reply plays");
    r.h.playing(false);
    // still dead after the reply: half a second of it and the notice goes out
    r.feed(&vec![0.0; 16_000]);
    r.wait("the held notice", |e| silent_inputs(e) == 1);
    let seen = r.close();
    assert_eq!(silent_inputs(&seen), 1, "once");
}

#[test]
fn a_held_notice_is_dropped_when_the_mic_is_heard_again_after_playback() {
    // The input is flat for the whole reply (echo cancelling) and alive right after it: the order a real room gives.
    let r = rig(FakeBrain::says("Sure."));
    r.h.playing(true);
    r.feed(&vec![0.0; 16_000 * 3]);
    wait_levels(&r, 60);
    r.h.playing(false);
    r.feed(&[tone(0.2), vec![0.0; 16_000]].concat());
    let end = Instant::now() + Duration::from_secs(10);
    while !r.events.lock().unwrap().iter().any(|e| matches!(e, ConverseEvent::Level { rms, .. } if *rms > 0.05)) {
        assert!(Instant::now() < end, "no live level");
        std::thread::sleep(Duration::from_millis(5));
    }
    wait_levels(&r, 60 + 4 + 20);
    let seen = r.close();
    assert_eq!(silent_inputs(&seen), 0, "{seen:?}");
}

#[test]
fn a_dead_mic_with_no_reply_playing_is_told_at_once() {
    let r = rig(FakeBrain::says("Sure."));
    r.feed(&vec![0.0; 16_000 * 3]);
    r.wait("the notice", |e| silent_inputs(e) == 1);
    r.close();
}

#[test]
fn a_timing_from_the_brain_reaches_the_row_and_the_page_hears_nothing_of_it() {
    use super::super::turnlog::KunTiming;
    let t = KunTiming { total: Some(905), model: Some(640), from: Some("memory".into()), ..KunTiming::default() };
    let brain = FakeBrain::new(vec![BrainEvent::Delta("Hello there. ".into()), BrainEvent::Timing(t.clone()), BrainEvent::Done(ReplySource::Haiku)], false);
    let (r, rows) = logging_rig(brain);
    r.feed(&utterance());
    r.wait("reply done", |e| done(e, 1));
    r.h.playing(true);
    r.h.playing(false);
    let got = wait_rows(&rows, 1);
    let events = r.close();
    assert_eq!(got[0].kun, Some(t));
    let words: String = events.iter().filter_map(|e| if let ConverseEvent::ReplyDelta { text, .. } = e { Some(text.as_str()) } else { None }).collect();
    assert_eq!(words, "Hello there. ", "a timing is no words");
}

#[path = "converse_tongue_test.rs"]
mod tongue;

// ───────────── what a turn carries, and how names are said (machine#223) ─────────────

#[test]
fn the_brain_is_told_the_screen_the_time_and_the_chat_that_may_go() {
    let look = screen::Look::new(Some("settings/voice".into()), Some(120), Some(crate::pack::DataClass::Own));
    look.push_chat(vec![ChatTurn { role: "user".into(), text: "hi".into() }], Some(false));
    let brain = FakeBrain::says("Ok.");
    let r = rig_with(brain.clone(), FakeSpeaker::new(false), |c| c.look = look.clone());
    r.feed(&utterance());
    r.wait("reply done", |e| done(e, 1));
    // The chat turns private while the conversation is open: the next turn carries none.
    r.h.chat(vec![ChatTurn { role: "user".into(), text: "secret".into() }], Some(true));
    r.feed(&utterance());
    r.wait("second reply", |e| done(e, 2));
    r.close();
    let seen = brain.seen.lock().unwrap();
    assert_eq!(seen[0].screen.as_deref(), Some("settings/voice"));
    assert!(seen[0].time.as_deref().is_some_and(|t| t.ends_with("+02:00")));
    assert_eq!(seen[0].chat, vec![ChatTurn { role: "user".into(), text: "hi".into() }]);
    assert_eq!(seen[1].chat, Vec::<ChatTurn>::new());
    assert_eq!(seen[1].screen.as_deref(), Some("settings/voice"));
}

#[test]
fn the_turn_row_has_no_field_for_the_screen_the_time_or_the_chat() {
    let look = screen::Look::new(Some("secretscreen".into()), Some(120), Some(crate::pack::DataClass::Own));
    look.push_chat(vec![ChatTurn { role: "user".into(), text: "secretchat".into() }], Some(false));
    let (r, rows) = {
        let rows = Arc::new(Mutex::new(Vec::new()));
        let store = Arc::clone(&rows);
        let r = rig_with(FakeBrain::says("Ok."), FakeSpeaker::new(false), move |c| {
            c.look = look;
            c.log = Some(Arc::new(move |row| store.lock().unwrap().push(row)));
        });
        (r, rows)
    };
    r.feed(&utterance());
    r.wait("reply done", |e| done(e, 1));
    r.h.playing(true);
    r.h.playing(false);
    let got = wait_rows(&rows, 1);
    r.close();
    let json = serde_json::to_value(&got[0]).unwrap();
    for key in json.as_object().unwrap().keys() {
        assert!(!["screen", "time", "chat", "text", "history"].contains(&key.as_str()), "{key}");
    }
    let text = json.to_string();
    assert!(!text.contains("secretscreen") && !text.contains("secretchat") && !text.contains("+02:00"), "{text}");
}

#[test]
fn an_arabic_reply_is_voiced_with_arabic_names_and_shown_with_the_latin_one() {
    let events = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&events);
    let sink: ConverseSink = Arc::new(move |e| store.lock().unwrap().push(e));
    let mut cfg = ConverseConfig::new(1, Arc::new(AtomicU32::new(1)), Some("ar".into()), String::new());
    cfg.session.interims = false;
    let (speaker, brain) = (FakeSpeaker::new(false), FakeBrain::says("افتح hogwarts الآن."));
    let h = spawn(cfg, FakeTr::new("ar"), brain, speaker.clone(), sink);
    for c in utterance().chunks(1600) {
        h.feed(c.to_vec());
    }
    let end = Instant::now() + Duration::from_secs(10);
    while !events.lock().unwrap().iter().any(|e| matches!(e, ConverseEvent::ReplyDone { .. })) {
        assert!(Instant::now() < end, "no reply");
        std::thread::sleep(Duration::from_millis(5));
    }
    h.stop();
    let shown: String = events.lock().unwrap().iter().filter_map(|e| if let ConverseEvent::ReplyDelta { text, .. } = e { Some(text.clone()) } else { None }).collect();
    assert!(shown.contains("hogwarts") && !shown.contains("هوغوارتس"), "{shown}");
    let said = speaker.said.lock().unwrap().clone();
    assert!(said.iter().any(|(s, lang)| s.contains("هوغوارتس") && !s.contains("hogwarts") && lang == "ar"), "{said:?}");
}
