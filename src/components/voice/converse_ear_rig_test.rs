//! The speech gate through the whole actor (`ear.rs`, `converse_barge.rs`, `converse_echo.rs`).
use super::*;
use crate::voice::ear::{Ear, Load, Net, Slot};

/// Speech where a 512-sample window peaks over 0.2: the `tone`, not the `mumble`.
struct Loud;

impl Net for Loud {
    fn windows(&mut self, pcm: &[f32]) -> Option<Vec<f32>> {
        Some(pcm.chunks(512).map(|w| if w.iter().any(|s| s.abs() > 0.2) { 0.9 } else { 0.05 }).collect())
    }
}

fn gate() -> Slot {
    Slot::of(Ear::new(0.006, Box::new(|| Load::Ready(Box::new(Loud)))))
}

/// Answers each decode with the next phrase (the last one again after that).
struct Say(Mutex<Vec<&'static str>>);

impl Transcriber for Say {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        if job.draft || job.pcm.iter().fold(0.0_f32, |p, s| p.max(s.abs())) < 0.2 {
            return Ok((String::new(), "en".into()));
        }
        let mut all = self.0.lock().unwrap();
        let text = if all.len() > 1 { all.remove(0) } else { all[0] };
        Ok((text.into(), "en".into()))
    }
}

struct Started {
    h: ConverseHandle,
    events: Arc<Mutex<Vec<ConverseEvent>>>,
    brain: Arc<FakeBrain>,
    dir: tempfile::TempDir,
}

fn start(phrases: Vec<&'static str>, reply: &str) -> Started {
    let dir = tempfile::tempdir().unwrap();
    let events = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&events);
    let sink: ConverseSink = Arc::new(move |e| store.lock().unwrap().push(e));
    let mut cfg = ConverseConfig::new(1, Arc::new(AtomicU32::new(1)), Some("en".into()), String::new());
    cfg.session.interims = false;
    cfg.ear = gate();
    cfg.notes = Notes::into(dir.path());
    // The reply stays in flight until it is cut, like a long answer.
    let brain = FakeBrain::new(vec![BrainEvent::Delta(reply.into())], true);
    let h = spawn(cfg, Arc::new(Say(Mutex::new(phrases))), brain.clone(), FakeSpeaker::new(false), sink);
    Started { h, events, brain, dir }
}

impl Started {
    fn feed(&self, pcm: &[f32]) {
        for c in pcm.chunks(1600) {
            self.h.feed(c.to_vec());
        }
    }
    fn wait(&self, what: &str, f: impl Fn(&[ConverseEvent]) -> bool) -> Vec<ConverseEvent> {
        let end = Instant::now() + Duration::from_secs(10);
        loop {
            let seen = self.events.lock().unwrap().clone();
            if f(&seen) {
                return seen;
            }
            assert!(Instant::now() < end, "timed out waiting for {what}");
            std::thread::sleep(Duration::from_millis(5));
        }
    }
    /// A first turn whose reply has reached the page, then Kun audible.
    fn playing(&self) {
        self.feed(&utterance());
        self.wait("the reply's audio", |e| e.iter().any(|x| matches!(x, ConverseEvent::ReplyAudio { .. })));
        self.h.playing(true);
    }
    /// Lines of `voice-cuts.jsonl` after the conversation is over: one per cut made by sound.
    fn sound_cuts(&self) -> usize {
        self.h.stop();
        self.wait("closed", |e| e.iter().any(|x| matches!(x, ConverseEvent::Closed { .. })));
        std::thread::sleep(Duration::from_millis(100));
        std::fs::read_to_string(self.dir.path().join("voice-cuts.jsonl")).map_or(0, |t| t.lines().count())
    }
}

#[test]
fn a_loud_sound_the_gate_refuses_neither_cuts_a_reply_nor_makes_a_piece() {
    let r = start(vec!["hello kun"], "Sure thing. ");
    r.playing();
    r.feed(&[mumble(1.0), room(1.2)].concat());
    std::thread::sleep(Duration::from_millis(500));
    let seen = r.events.lock().unwrap().clone();
    assert!(barges(&seen).is_empty() && user_finals(&seen) == 1, "{seen:?}");
    r.feed(&[tone(1.0), room(1.2)].concat());
    let seen = r.wait("the cut", |e| !barges(e).is_empty());
    assert_eq!(barges(&seen), [1]);
    assert_eq!(r.sound_cuts(), 1);
}

#[test]
fn a_word_shorter_than_the_run_still_cuts_when_its_words_come_back() {
    let r = start(vec!["hello kun", "stop"], "Sure thing. ");
    r.playing();
    r.feed(&[tone(0.3), room(1.2)].concat());
    let seen = r.wait("the second turn", |e| user_finals(e) == 2);
    let cut = seen.iter().position(|e| matches!(e, ConverseEvent::BargeIn { .. })).expect("the reply was cut");
    let turn = seen.iter().position(|e| matches!(e, ConverseEvent::UserFinal { turn: 2, .. })).unwrap();
    assert!(cut < turn, "stop playback before the next turn starts");
    assert_eq!(r.sound_cuts(), 0, "the sound alone did not cut it: its words did");
}

#[test]
fn a_final_that_repeats_what_kun_said_over_its_voice_starts_no_turn_and_its_early_brain_is_dropped() {
    let r = start(vec!["hello kun", "sure thing for you"], "Sure thing for you. ");
    r.playing();
    r.feed(&[tone(1.0), room(1.2)].concat());
    r.wait("the cut", |e| !barges(e).is_empty());
    std::thread::sleep(Duration::from_secs(1));
    assert_eq!(user_finals(&r.events.lock().unwrap()), 1, "the echo started no turn");
    // The early decode may have started a brain on the echo's words: it was cancelled, with the first turn's.
    let end = Instant::now() + Duration::from_secs(5);
    while r.brain.cancelled.load(Ordering::SeqCst) < r.brain.seen.lock().unwrap().len() && Instant::now() < end {
        std::thread::sleep(Duration::from_millis(5));
    }
    assert_eq!(r.brain.cancelled.load(Ordering::SeqCst), r.brain.seen.lock().unwrap().len(), "no brain is left running");
    // The same words with Kun silent are a person's.
    r.h.playing(false);
    r.feed(&[tone(1.0), room(1.2)].concat());
    r.wait("a real turn", |e| user_finals(e) == 2);
}

#[test]
fn a_nod_over_kuns_voice_lets_it_go_on_and_after_a_question_it_is_an_answer() {
    let r = start(vec!["hello kun", "yeah"], "Sure thing. ");
    r.playing();
    r.feed(&[tone(0.3), room(1.2)].concat());
    std::thread::sleep(Duration::from_millis(700));
    let seen = r.events.lock().unwrap().clone();
    assert!(barges(&seen).is_empty() && user_finals(&seen) == 1, "{seen:?}");
    let r = start(vec!["hello kun", "yeah"], "Shall I send it? ");
    r.playing();
    r.feed(&[tone(0.3), room(1.2)].concat());
    r.wait("the answer's turn", |e| user_finals(e) == 2);
}

#[test]
fn wait_quiets_kun_and_starts_no_turn() {
    let r = start(vec!["hello kun", "wait"], "Sure thing. ");
    r.playing();
    r.feed(&[tone(0.3), room(1.2)].concat());
    r.wait("the cut", |e| !barges(e).is_empty());
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!((user_finals(&r.events.lock().unwrap()), r.brain.seen.lock().unwrap().len()), (1, 1));
}

#[test]
fn one_minute_is_a_wait_unless_kun_has_just_asked_something() {
    let r = start(vec!["hello kun", "one minute"], "How long does it take? ");
    r.playing();
    r.feed(&[tone(0.3), room(1.2)].concat());
    r.wait("the answer's turn", |e| user_finals(e) == 2);
    let r = start(vec!["hello kun", "one minute"], "Sure thing. ");
    r.playing();
    r.feed(&[tone(0.3), room(1.2)].concat());
    r.wait("the cut", |e| !barges(e).is_empty());
    std::thread::sleep(Duration::from_millis(300));
    assert_eq!(user_finals(&r.events.lock().unwrap()), 1);
}
