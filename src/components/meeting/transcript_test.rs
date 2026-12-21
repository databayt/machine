#![allow(
    clippy::cast_precision_loss,
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss
)]
use std::{
    f32::consts::TAU,
    sync::{
        Mutex,
        atomic::{AtomicU32, Ordering},
        mpsc,
    },
    time::Duration,
};

use super::*;
use crate::voice::session::Job;

fn tone(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize)
        .map(|i| 0.3 * (TAU * 440.0 * i as f32 / 16_000.0).sin())
        .collect()
}

fn room(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize)
        .map(|i| 0.0015 * ((i % 7) as f32 - 3.0) / 3.0)
        .collect()
}

/// One spoken sentence that a pause closes.
fn sentence() -> Vec<f32> {
    [room(0.5), tone(1.0), room(1.0)].concat()
}

/// Answers `piece N` for the Nth decode, in the language its list names.
struct Fake {
    n: AtomicU32,
    langs: Vec<&'static str>,
    /// What the language check hears, when it is asked.
    tongue: Option<crate::voice::engine::Tongue>,
    /// The language each decode was forced to (`None`: left to whisper).
    asked: Mutex<Vec<Option<String>>>,
}

impl Transcriber for Fake {
    fn detect(&self, _pcm: &[f32]) -> Option<crate::voice::engine::Tongue> {
        self.tongue
    }

    fn transcribe(&self, job: &Job) -> Result<(String, String), crate::voice::VoiceError> {
        self.asked.lock().unwrap().push(job.lang.clone());
        let n = self.n.fetch_add(1, Ordering::SeqCst);
        let lang = self.langs.get(n as usize).copied().unwrap_or("en");
        Ok((format!("piece {}", n + 1), lang.into()))
    }
}

struct Rig {
    t: Transcript,
    events: Arc<Mutex<Vec<TranscriptEvent>>>,
    rx: mpsc::Receiver<()>,
}

fn rig(langs: Vec<&'static str>, limits: Limits) -> Rig {
    rig_hearing(langs, limits, None).0
}

/// A rig whose transcriber hears `tongue` in the language check, and the list of languages its decodes were asked for.
fn rig_hearing(
    langs: Vec<&'static str>,
    limits: Limits,
    tongue: Option<crate::voice::engine::Tongue>,
) -> (Rig, Arc<Fake>) {
    let fake = Arc::new(Fake {
        n: AtomicU32::new(0),
        langs,
        tongue,
        asked: Mutex::new(Vec::new()),
    });
    let events = Arc::new(Mutex::new(Vec::new()));
    let (tx, rx) = mpsc::channel();
    let store = Arc::clone(&events);
    let emit: Emit = Arc::new(move |e| {
        store.lock().unwrap().push(e);
        let _ = tx.send(());
    });
    let setup = Setup {
        transcriber: Arc::clone(&fake) as Arc<dyn Transcriber>,
        hot_prompt: String::new(),
        fallback_lang: "en".into(),
        limits,
        emit,
        safety: Duration::from_secs(5),
        wait: Duration::from_secs(10),
    };
    (
        Rig {
            t: Transcript::new(setup, Instant::now()),
            events,
            rx,
        },
        fake,
    )
}

impl Rig {
    /// Waits until `n` events of any kind have arrived.
    fn wait(&self, n: usize) {
        while self.events.lock().unwrap().len() < n {
            self.rx
                .recv_timeout(Duration::from_secs(10))
                .expect("an event in time");
        }
    }

    fn lines(&self) -> Vec<Line> {
        self.events
            .lock()
            .unwrap()
            .iter()
            .filter_map(|e| {
                if let TranscriptEvent::Line { line } = e {
                    Some(line.clone())
                } else {
                    None
                }
            })
            .collect()
    }
}

#[test]
fn each_speaker_gets_a_session_and_lines_are_named_and_ordered() {
    let r = rig(vec!["en", "ar"], Limits::default());
    r.t.feed("a", "Alice", sentence()).unwrap();
    r.wait(1);
    r.t.feed("b", "علي", sentence()).unwrap();
    r.wait(2);
    let lines = r.lines();
    assert_eq!(
        (
            lines[0].name.as_str(),
            lines[0].track.as_str(),
            lines[0].text.as_str(),
            lines[0].lang.as_str()
        ),
        ("Alice", "a", "piece 1", "en")
    );
    assert_eq!(
        (
            lines[1].name.as_str(),
            lines[1].track.as_str(),
            lines[1].lang.as_str()
        ),
        ("علي", "b", "ar")
    );
    assert!(lines[0].at_ms <= lines[1].at_ms);
    assert_eq!(lock(&r.t.tracks).live.len(), 2);
    assert_eq!(r.t.stop(), lines);
}

#[test]
fn stop_flushes_a_sentence_still_open_and_returns_everything() {
    let r = rig(vec![], Limits::default());
    r.t.feed("a", "Alice", [room(0.5), tone(1.0), room(0.3)].concat())
        .unwrap();
    assert!(r.lines().is_empty());
    let lines = r.t.stop();
    assert_eq!(lines.len(), 1);
    assert_eq!(lines[0].text, "piece 1");
    assert!(!r.t.running());
    // late audio after stop opens nothing and sends nothing
    let _ = r.t.feed("b", "Bob", sentence());
    assert_eq!(r.lines().len(), 1);
}

#[test]
fn a_thirteenth_voice_is_refused_once_and_a_freed_place_is_reused() {
    let r = rig(vec![], Limits::default());
    for i in 0..MAX_TRACKS {
        r.t.feed(&format!("t{i}"), "x", room(0.1)).unwrap();
    }
    assert!(matches!(
        r.t.feed("late", "Late", room(0.1)),
        Err(MeetError::TooMany)
    ));
    assert!(
        r.t.feed("late", "Late", room(0.1)).is_ok(),
        "told once, then dropped quietly"
    );
    let skipped = r
        .events
        .lock()
        .unwrap()
        .iter()
        .filter(|e| matches!(e, TranscriptEvent::Skipped { .. }))
        .count();
    assert_eq!(skipped, 1);
    assert_eq!(lock(&r.t.tracks).live.len(), MAX_TRACKS);
    r.t.end_track("t0");
    r.t.feed("t99", "New", room(0.1)).unwrap();
    assert_eq!(lock(&r.t.tracks).live.len(), MAX_TRACKS);
    assert!(r.t.stop().is_empty());
}

#[test]
fn the_size_limit_ends_the_transcript_with_a_notice_and_keeps_what_fitted() {
    let r = rig(
        vec![],
        Limits {
            bytes: 40,
            ..Limits::default()
        },
    );
    r.t.feed("a", "Alice", sentence()).unwrap();
    r.wait(1);
    r.t.feed("a", "Alice", sentence()).unwrap();
    r.wait(2);
    let ev = r.events.lock().unwrap().clone();
    assert!(matches!(ev[0], TranscriptEvent::Line { .. }));
    assert_eq!(ev[1], TranscriptEvent::Stopped { why: StopWhy::Size });
    assert!(!r.t.running());
    r.t.feed("a", "Alice", sentence()).unwrap();
    assert_eq!(r.t.stop().len(), 1);
    assert_eq!(
        r.events.lock().unwrap().len(),
        2,
        "nothing more after the notice"
    );
}

#[test]
fn the_time_limit_ends_it_at_the_next_chunk() {
    let r = rig(
        vec![],
        Limits {
            ms: 0,
            ..Limits::default()
        },
    );
    std::thread::sleep(Duration::from_millis(5));
    r.t.feed("a", "Alice", sentence()).unwrap();
    r.t.feed("a", "Alice", sentence()).unwrap();
    assert_eq!(
        *r.events.lock().unwrap(),
        vec![TranscriptEvent::Stopped { why: StopWhy::Time }]
    );
    assert!(lock(&r.t.tracks).live.is_empty());
    assert!(r.t.stop().is_empty());
}

#[test]
fn a_fresh_transcript_runs_and_a_cancelled_one_does_not() {
    let r = rig(vec![], Limits::default());
    assert!(r.t.running());
    r.t.feed("a", "Alice", sentence()).unwrap();
    r.t.cancel();
    assert!(!r.t.running());
    // A slow computer may have a line ready before the cancel: none comes after it.
    let before = r.lines().len();
    std::thread::sleep(Duration::from_millis(200));
    assert_eq!(r.lines().len(), before);
}

#[test]
fn the_language_falls_back_when_whisper_names_none() {
    let r = rig(vec!["Arabic-ish"], Limits::default());
    r.t.feed("a", "Alice", sentence()).unwrap();
    r.wait(1);
    assert_eq!(r.lines()[0].lang, "en");
    let _ = r.t.stop();
}

#[test]
fn the_session_events_are_read_by_their_kind() {
    use crate::meeting::transcript_event::{Heard, heard};
    assert_eq!(
        heard(&serde_json::json!({"kind": "final", "session": 1, "seq": 0, "text": "hello"})),
        Heard::Final("hello".into())
    );
    assert_eq!(
        heard(&serde_json::json!({"kind": "error", "session": 1, "msg": "bad"})),
        Heard::Error("bad".into())
    );
    assert_eq!(
        heard(&serde_json::json!({"kind": "closed", "session": 1})),
        Heard::Closed
    );
    assert_eq!(
        heard(&serde_json::json!({"kind": "level", "session": 1, "rms": 0.1})),
        Heard::Other
    );
}

#[test]
fn each_speaker_is_left_to_whisper_until_the_language_check_is_sure() {
    use crate::voice::engine::Tongue;
    // A check that hears Arabic locks the speaker's language before the decode; one that hears nothing leaves it free.
    let (r, fake) = rig_hearing(
        vec!["ar"],
        Limits::default(),
        Some(Tongue { ar: 0.9, en: 0.02 }),
    );
    r.t.feed("a", "علي", sentence()).unwrap();
    r.wait(1);
    assert_eq!(fake.asked.lock().unwrap()[0].as_deref(), Some("ar"));
    let _ = r.t.stop();
    let (r, fake) = rig_hearing(vec![], Limits::default(), None);
    r.t.feed("a", "Alice", sentence()).unwrap();
    r.wait(1);
    assert_eq!(fake.asked.lock().unwrap()[0], None);
    let _ = r.t.stop();
}
