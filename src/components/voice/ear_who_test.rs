#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss)]
use std::{
    sync::{
        Mutex,
        atomic::{AtomicUsize, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};

use super::*;

/// A stand-in for the speaker model: the person is the level of the piece's first sample (0.1 is person 0, 0.2 person 1).
struct Fake {
    calls: AtomicUsize,
    gate: Mutex<Option<mpsc::Receiver<()>>>,
    lens: Mutex<Vec<usize>>,
}

struct Handle(Arc<Fake>);

impl Embed for Handle {
    fn embed(&self, pcm: &[f32]) -> Option<Voice> {
        let n = self.0.calls.fetch_add(1, Ordering::SeqCst);
        self.0.lens.lock().unwrap().push(pcm.len());
        if let Some(rx) = self.0.gate.lock().unwrap().as_ref() {
            let _ = rx.recv();
        }
        let p = (pcm[0] * 10.0).round() as usize - 1;
        let mut v = vec![0.0_f32; 12];
        v[p] = 1.0;
        let mut x = (n as u32 + 1).wrapping_mul(2_654_435_761);
        for slot in v.iter_mut().skip(6) {
            x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            *slot += ((x >> 16) as f32 / 65_536.0 - 0.5) * 0.4;
        }
        Voice::from_slice(&v)
    }
}

struct Rig {
    who: Who,
    dir: tempfile::TempDir,
    fake: Arc<Fake>,
    loads: Arc<AtomicUsize>,
}

fn rig_with(on: bool, found: impl Fn(usize, Arc<Fake>) -> Found + Send + 'static) -> Rig {
    let dir = tempfile::tempdir().unwrap();
    let fake = Arc::new(Fake { calls: AtomicUsize::new(0), gate: Mutex::new(None), lens: Mutex::new(Vec::new()) });
    let loads = Arc::new(AtomicUsize::new(0));
    let (f, l) = (fake.clone(), loads.clone());
    let loader: Loader = Box::new(move || found(l.fetch_add(1, Ordering::SeqCst), f.clone()));
    let who = Who::spawn(Config { dir: dir.path().to_owned(), model: "m".into(), on, loader });
    Rig { who, dir, fake, loads }
}

fn rig(on: bool) -> Rig {
    rig_with(on, |_, f| Found::Ready(Box::new(Handle(f))))
}

/// `secs` of one person's speech.
fn speech(person: usize, secs: f32) -> Vec<f32> {
    vec![0.1 * (person + 1) as f32; (secs * 16_000.0) as usize]
}

impl Rig {
    fn file(&self) -> std::path::PathBuf {
        self.dir.path().join("voice-id.json")
    }
    fn scores(&self) -> Vec<serde_json::Value> {
        std::fs::read_to_string(self.dir.path().join("voice-scores.jsonl")).unwrap_or_default().lines().map(|l| serde_json::from_str(l).unwrap()).collect()
    }
    /// Eight dictation pieces over two dictations: the voice is known.
    fn teach(&self, person: usize) {
        for _ in 0..2 {
            let feed = self.who.feed(Source::Dictation, None);
            for _ in 0..4 {
                feed.piece(&speech(person, 3.0), false);
                self.who.settle();
            }
        }
    }
}

fn wait(what: &str, f: impl Fn() -> bool) {
    let end = Instant::now() + Duration::from_secs(10);
    while !f() {
        assert!(Instant::now() < end, "timed out waiting for {what}");
        std::thread::sleep(Duration::from_millis(2));
    }
}

#[test]
fn eight_dictated_pieces_from_two_sessions_teach_the_voice() {
    let r = rig(true);
    assert_eq!(r.who.status(), VoiceIdStatus { on: true, learned: false, pieces: 0, needed: 8, dictate: 2 });
    r.teach(0);
    let st = r.who.status();
    assert!(st.learned && st.pieces == 8, "{st:?}");
    assert!(r.scores().is_empty(), "nobody was known while it learned, so nothing was scored");
    assert!(r.fake.lens.lock().unwrap().iter().all(|n| *n == SAMPLES), "the model gets exactly 3 s");
}

#[test]
fn a_known_voice_scores_each_piece_with_numbers_only() {
    let r = rig(true);
    r.teach(0);
    let live = r.who.feed(Source::Live, None);
    live.piece(&speech(0, 5.2), false);
    live.piece(&speech(1, 3.0), true);
    r.who.settle();
    let rows = r.scores();
    assert_eq!(rows.len(), 2);
    let keys: Vec<&str> = rows[0].as_object().unwrap().keys().map(String::as_str).collect();
    let mut sorted = keys.clone();
    sorted.sort_unstable();
    assert_eq!(sorted, ["at", "over_kun", "score", "secs", "source", "v"]);
    assert_eq!((rows[0]["source"].as_str(), rows[0]["over_kun"].as_bool(), rows[0]["secs"].as_f64()), (Some("live"), Some(false), Some(5.2)));
    assert!(rows[0]["score"].as_f64().unwrap() > 0.9, "the owner");
    assert!(rows[1]["score"].as_f64().unwrap() < 0.3, "someone else");
    assert_eq!(rows[1]["over_kun"].as_bool(), Some(true));
    let text = std::fs::read_to_string(r.dir.path().join("voice-scores.jsonl")).unwrap();
    assert!(!text.contains('[') && text.lines().all(|l| l.len() < 120), "no print, no audio, no text");
}

#[test]
fn a_piece_over_kun_is_scored_and_teaches_nothing() {
    let r = rig(true);
    r.teach(0);
    let before = std::fs::read(r.file()).unwrap();
    r.who.feed(Source::Live, None).piece(&speech(0, 3.0), true);
    r.who.settle();
    assert_eq!(std::fs::read(r.file()).unwrap(), before);
    assert_eq!(r.scores().len(), 1);
}

#[test]
fn a_piece_under_three_seconds_is_neither_scored_nor_learned() {
    let r = rig(true);
    r.teach(0);
    r.who.feed(Source::Live, None).piece(&speech(0, 2.99), false);
    r.who.settle();
    assert!(r.scores().is_empty());
    assert_eq!(r.fake.calls.load(Ordering::SeqCst), 8);
}

#[test]
fn off_writes_nothing_and_never_loads_the_model() {
    let r = rig(false);
    let feed = r.who.feed(Source::Dictation, None);
    for _ in 0..10 {
        feed.piece(&speech(0, 3.0), false);
    }
    r.who.settle();
    assert!(!r.file().exists() && r.scores().is_empty());
    assert_eq!((r.fake.calls.load(Ordering::SeqCst), r.loads.load(Ordering::SeqCst)), (0, 0));
    assert!(!r.who.status().on);
}

#[test]
fn turning_it_off_keeps_the_voice_and_stops_scoring_until_it_is_on_again() {
    let r = rig(true);
    r.teach(0);
    r.who.set_on(false).unwrap();
    assert!(!store::load_on(r.dir.path()));
    let live = r.who.feed(Source::Live, None);
    live.piece(&speech(0, 3.0), false);
    r.who.settle();
    assert!(r.scores().is_empty());
    assert!(r.who.status().learned, "the voice is kept until Forget");
    r.who.set_on(true).unwrap();
    live.piece(&speech(0, 3.0), false);
    r.who.settle();
    assert_eq!(r.scores().len(), 1);
}

#[test]
fn a_piece_in_flight_while_off_is_dropped() {
    let r = rig(true);
    let (open, rx) = mpsc::channel();
    *r.fake.gate.lock().unwrap() = Some(rx);
    r.who.feed(Source::Dictation, None).piece(&speech(0, 3.0), false);
    wait("the model", || r.fake.calls.load(Ordering::SeqCst) == 1);
    r.who.set_on(false).unwrap();
    drop(open);
    r.who.settle();
    assert!(!r.file().exists());
}

#[test]
fn forget_while_a_piece_is_in_flight_does_not_bring_the_voice_back() {
    let r = rig(true);
    r.teach(0);
    let (open, rx) = mpsc::channel();
    *r.fake.gate.lock().unwrap() = Some(rx);
    let live = r.who.feed(Source::Live, None);
    live.piece(&speech(0, 3.0), false);
    wait("the model", || r.fake.calls.load(Ordering::SeqCst) == 9);
    r.who.forget().unwrap();
    drop(open);
    r.who.settle();
    assert!(!r.file().exists(), "the file stayed deleted");
    assert!(!r.who.status().learned);
    // A piece heard after Forget is a new beginning.
    live.piece(&speech(0, 3.0), false);
    r.who.settle();
    assert!(r.file().exists() && r.who.status().pieces == 1);
}

#[test]
fn a_full_queue_never_blocks_the_sender() {
    let r = rig(true);
    let (open, rx) = mpsc::channel();
    *r.fake.gate.lock().unwrap() = Some(rx);
    let feed = r.who.feed(Source::Live, None);
    let pcm = speech(0, 3.0);
    feed.piece(&pcm, false);
    wait("the model", || r.fake.calls.load(Ordering::SeqCst) == 1);
    let start = Instant::now();
    for _ in 0..200 {
        feed.piece(&pcm, false);
    }
    assert!(start.elapsed() < Duration::from_secs(2), "200 pieces took {:?}", start.elapsed());
    drop(open);
    r.who.settle();
    assert!(r.fake.calls.load(Ordering::SeqCst) <= 1 + 4, "the rest were dropped, not queued");
}

#[test]
fn a_damaged_file_is_replaced_by_what_is_heard_next() {
    let r = rig(true);
    std::fs::write(r.file(), "garbage").unwrap();
    r.who.feed(Source::Dictation, None).piece(&speech(0, 3.0), false);
    r.who.settle();
    assert_eq!(r.who.status().pieces, 1);
}

#[test]
fn a_model_that_is_missing_is_looked_for_later_and_one_that_would_not_load_is_not() {
    let missing = rig_with(true, |_, _| Found::Missing);
    let broken = rig_with(true, |_, _| Found::Broken);
    for r in [&missing, &broken] {
        let feed = r.who.feed(Source::Dictation, None);
        for _ in 0..3 {
            feed.piece(&speech(0, 3.0), false);
            r.who.settle();
        }
        assert_eq!(r.loads.load(Ordering::SeqCst), 1, "not again at once");
        assert!(!r.file().exists());
    }
}

#[test]
fn the_person_is_told_once_even_when_the_voice_was_learned_in_a_dictation() {
    let r = rig(true);
    r.teach(0);
    let told = Arc::new(AtomicUsize::new(0));
    let t = told.clone();
    let notify: Notify = Arc::new(move || {
        t.fetch_add(1, Ordering::SeqCst);
    });
    let live = r.who.feed(Source::Live, Some(notify));
    live.piece(&speech(0, 3.0), false);
    r.who.settle();
    live.piece(&speech(0, 3.0), false);
    r.who.settle();
    assert_eq!(told.load(Ordering::SeqCst), 1);
    assert!(store::load(r.dir.path(), "m").told);
}

#[test]
fn two_sessions_at_once_leave_one_good_file() {
    let r = rig(true);
    let threads: Vec<_> = (0..2)
        .map(|i| {
            let (who, source) = (r.who.clone(), if i == 0 { Source::Dictation } else { Source::Live });
            std::thread::spawn(move || {
                let feed = who.feed(source, None);
                for _ in 0..30 {
                    feed.piece(&speech(0, 3.0), false);
                    std::thread::sleep(Duration::from_millis(1));
                }
            })
        })
        .collect();
    for t in threads {
        t.join().unwrap();
    }
    r.who.settle();
    let st = store::load(r.dir.path(), "m");
    assert!(st.learner.sane() && st.learner.progress().0 > 0);
}

#[test]
fn every_session_has_its_own_conversation_number() {
    let r = rig(true);
    let all: Vec<u64> = (0..5).map(|_| r.who.feed(Source::Live, None).conv).collect();
    assert!(all.windows(2).all(|w| w[0] < w[1]));
}

#[cfg(feature = "voice")]
#[test]
fn the_window_is_the_speaker_models_input() {
    assert_eq!(SAMPLES, super::super::print::SAMPLES);
}
