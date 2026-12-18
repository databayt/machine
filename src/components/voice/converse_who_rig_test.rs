//! The voice learner beside a conversation (`ear_who.rs`, machine#242): it scores and never changes what the page is told.
use std::sync::mpsc;

use super::*;
use crate::voice::ear::{
    learn::{Source, Voice},
    who::{Config, Embed, Feed, Found, Who},
};

fn feed(h: &ConverseHandle, pcm: &[f32]) {
    for c in pcm.chunks(1600) {
        h.feed(c.to_vec());
    }
}

fn wait(events: &Mutex<Vec<ConverseEvent>>, what: &str, f: impl Fn(&[ConverseEvent]) -> bool) {
    let end = Instant::now() + Duration::from_secs(10);
    while !f(&events.lock().unwrap()) {
        assert!(Instant::now() < end, "timed out waiting for {what}");
        std::thread::sleep(Duration::from_millis(5));
    }
}

/// Everything is person 0, a little different each time; blocks while a gate is held.
struct One {
    calls: Arc<AtomicUsize>,
    gate: Arc<Mutex<Option<mpsc::Receiver<()>>>>,
}

impl Embed for One {
    fn embed(&self, _pcm: &[f32]) -> Option<Voice> {
        let n = self.calls.fetch_add(1, Ordering::SeqCst);
        if let Some(rx) = self.gate.lock().unwrap().as_ref() {
            let _ = rx.recv();
        }
        let mut v = vec![1.0, 0.0, 0.0, 0.0];
        v[1 + n % 3] = 0.02 * (n % 5) as f32;
        Voice::from_slice(&v)
    }
}

struct Rig {
    who: Who,
    dir: tempfile::TempDir,
    calls: Arc<AtomicUsize>,
    gate: Arc<Mutex<Option<mpsc::Receiver<()>>>>,
}

fn rig() -> Rig {
    let dir = tempfile::tempdir().unwrap();
    let (calls, gate) = (Arc::new(AtomicUsize::new(0)), Arc::new(Mutex::new(None)));
    let (c, g) = (calls.clone(), gate.clone());
    let loader = Box::new(move || Found::Ready(Box::new(One { calls: c.clone(), gate: g.clone() })));
    let who = Who::spawn(Config { dir: dir.path().to_owned(), model: "m".into(), on: true, loader });
    Rig { who, dir, calls, gate }
}

/// A sentence of 3.5 s, then a pause longer than the hangover.
fn long_utterance() -> Vec<f32> {
    [room(0.5), tone(3.5), room(1.2)].concat()
}

/// Two long sentences: the events the page gets, as text.
fn talk(who: Option<Feed>, playing_second: bool) -> (Vec<String>, ConverseHandle) {
    talk_then(who, playing_second, |_| {})
}

/// `talk`, with something done between the two sentences.
fn talk_then(who: Option<Feed>, playing_second: bool, between: impl Fn(&ConverseHandle)) -> (Vec<String>, ConverseHandle) {
    let events = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&events);
    let sink: ConverseSink = Arc::new(move |e| store.lock().unwrap().push(e));
    let mut cfg = ConverseConfig::new(1, Arc::new(AtomicU32::new(1)), Some("en".into()), String::new());
    cfg.notes.who = who;
    let h = spawn(cfg, FakeTr::new("en"), FakeBrain::says("Fine. "), FakeSpeaker::new(false), sink);
    feed(&h, &long_utterance());
    wait(&events, "the first turn", |e| user_finals(e) == 1 && done(e, 1));
    h.playing(playing_second);
    between(&h);
    feed(&h, &long_utterance());
    wait(&events, "the second turn", |e| user_finals(e) == 2);
    h.playing(false);
    // A stop cuts a reply that is still coming, so the two runs are only alike once it is done.
    wait(&events, "the second reply", |e| done(e, 2));
    h.stop();
    wait(&events, "the end", |e| e.iter().any(|x| matches!(x, ConverseEvent::Closed { .. })));
    // Levels come from the listening thread, so only their number is the same from one run to the next; the rest keep their order.
    let all = events.lock().unwrap().clone();
    let levels = all.iter().filter(|e| matches!(e, ConverseEvent::Level { .. })).count();
    let mut text: Vec<String> = all.iter().filter(|e| !matches!(e, ConverseEvent::Level { .. })).map(|e| serde_json::to_string(e).unwrap()).collect();
    text.push(format!("{levels} levels"));
    (text, h)
}

#[test]
fn a_conversation_tells_the_page_the_same_with_the_learner_on_and_off() {
    let (without, _) = talk(None, false);
    let r = rig();
    let (with, _) = talk(Some(r.who.feed(Source::Live, None)), false);
    r.who.settle();
    assert_eq!(with, without);
    assert!(r.calls.load(Ordering::SeqCst) >= 1, "the pieces did reach the learner");
}

#[test]
fn a_learner_that_is_stuck_changes_nothing_and_holds_nothing_up() {
    let (without, _) = talk(None, false);
    let r = rig();
    let (open, rx) = mpsc::channel();
    *r.gate.lock().unwrap() = Some(rx);
    let started = Instant::now();
    let (with, _) = talk(Some(r.who.feed(Source::Live, None)), false);
    assert!(started.elapsed() < Duration::from_secs(8));
    assert_eq!(with, without);
    drop(open);
    r.who.settle();
}

#[test]
fn a_piece_that_closed_while_kun_was_audible_is_marked_so() {
    let r = rig();
    for _ in 0..2 {
        let dictation = r.who.feed(Source::Dictation, None);
        for _ in 0..4 {
            dictation.piece(&tone(3.0), false);
            r.who.settle();
        }
    }
    assert!(r.who.status().learned);
    talk(Some(r.who.feed(Source::Live, None)), true);
    r.who.settle();
    let rows: Vec<serde_json::Value> = std::fs::read_to_string(r.dir.path().join("voice-scores.jsonl")).unwrap().lines().map(|l| serde_json::from_str(l).unwrap()).collect();
    let over: Vec<bool> = rows.iter().map(|r| r["over_kun"].as_bool().unwrap()).collect();
    assert_eq!(over, [false, true], "the first piece was heard alone, the second over Kun");
}

#[test]
fn a_chat_that_turns_private_teaches_nothing_from_then_on() {
    let r = rig();
    talk_then(Some(r.who.feed(Source::Live, None)), false, |h| h.chat(Vec::new(), Some(true)));
    r.who.settle();
    assert_eq!(r.calls.load(Ordering::SeqCst), 1, "only the sentence before it was private");
}
