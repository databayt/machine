#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss, clippy::unnecessary_wraps)]
use std::{
    collections::VecDeque,
    f32::consts::TAU,
    sync::{Arc, Mutex, atomic::AtomicU32, mpsc},
    time::Duration,
};

use super::*;
use crate::voice::{
    converse::hold::{HOLD_FRAMES, HoldLink},
    session::{Job, Sink, SessionConfig, SessionHandle, Transcriber, spawn},
    types::{SessionEvent, VoiceError},
};

fn tone(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| 0.3 * (TAU * 440.0 * i as f32 / 16_000.0).sin()).collect()
}

fn room(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| 0.0015 * ((i % 7) as f32 - 3.0) / 3.0).collect()
}

fn tongue(ar: f32, en: f32) -> Option<Tongue> {
    Some(Tongue { ar, en })
}

// ───────────── the rule ─────────────

#[test]
fn it_switches_at_the_threshold_and_not_under_it() {
    // 0.75 of ar + en is exactly representable: the threshold is a parameter.
    assert_eq!(decide(Some("en"), tongue(0.75, 0.25), 0.75), Verdict::Switch("ar"));
    assert_eq!(decide(Some("en"), tongue(0.74, 0.26), 0.75), Verdict::Unsure, "just under: a thin margin");
    assert_eq!(decide(Some("ar"), tongue(0.25, 0.75), 0.75), Verdict::Switch("en"));
    assert_eq!(decide(Some("en"), tongue(0.81, 0.19), SWITCH_AT), Verdict::Switch("ar"));
    assert_eq!(decide(Some("en"), tongue(0.79, 0.21), SWITCH_AT), Verdict::Unsure);
}

#[test]
fn the_current_language_winning_confirms_it_and_a_thin_margin_confirms_nothing() {
    assert_eq!(decide(Some("en"), tongue(0.1, 0.9), SWITCH_AT), Verdict::Stay);
    assert_eq!(decide(Some("en"), tongue(0.4, 0.6), SWITCH_AT), Verdict::Stay, "the current language still wins");
    assert_eq!(decide(Some("en"), tongue(0.6, 0.4), SWITCH_AT), Verdict::Unsure, "the other wins, but not by enough");
    assert_eq!(decide(Some("ar"), tongue(0.7, 0.3), SWITCH_AT), Verdict::Stay);
}

#[test]
fn heard_neither_keeps_everything() {
    assert_eq!(decide(Some("en"), None, SWITCH_AT), Verdict::Unsure, "no answer");
    assert_eq!(decide(Some("en"), tongue(0.01, 0.02), SWITCH_AT), Verdict::Unsure, "ar + en under 0.05");
}

#[test]
fn with_no_language_yet_the_winner_must_clear_the_threshold() {
    assert_eq!(decide(None, tongue(0.9, 0.05), SWITCH_AT), Verdict::Switch("ar"));
    assert_eq!(decide(None, tongue(0.05, 0.9), SWITCH_AT), Verdict::Switch("en"));
    assert_eq!(decide(None, tongue(0.6, 0.4), SWITCH_AT), Verdict::Unsure);
}

#[test]
fn the_constants_are_the_ones_the_numbers_decided() {
    let l = Listen::default();
    assert_eq!((l.detect_after, l.min_close), (24_000, 16_000));
    assert!((l.switch_at - 0.80).abs() < 1e-6);
}

// ───────────── the session, with a scripted check ─────────────

/// Decodes in the language it is told (what the page forced) and answers the check from a script.
struct Scripted {
    script: Mutex<VecDeque<Option<Tongue>>>,
    /// The length of each piece the check was asked about.
    checks: Mutex<Vec<usize>>,
    jobs: Mutex<Vec<Job>>,
    /// Asked to wait longer at every early decode, as the tap does for a phrase that trails off.
    hold: Option<Arc<HoldLink>>,
}

impl Scripted {
    fn new(script: Vec<Option<Tongue>>) -> Arc<Self> {
        Arc::new(Self { script: Mutex::new(script.into()), checks: Mutex::new(Vec::new()), jobs: Mutex::new(Vec::new()), hold: None })
    }
    fn holding(script: Vec<Option<Tongue>>, link: &Arc<HoldLink>) -> Arc<Self> {
        Arc::new(Self { hold: Some(Arc::clone(link)), ..Arc::try_unwrap(Self::new(script)).unwrap_or_else(|_| unreachable!()) })
    }
    fn checks(&self) -> Vec<usize> {
        self.checks.lock().unwrap().clone()
    }
    /// The language of every decode, early ones included, in order.
    fn langs(&self) -> Vec<Option<String>> {
        self.jobs.lock().unwrap().iter().map(|j| j.lang.clone()).collect()
    }
}

impl Transcriber for Scripted {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        self.jobs.lock().unwrap().push(job.clone());
        if let (Some(_), Some(link)) = (job.early, &self.hold) {
            link.ask(HOLD_FRAMES);
        }
        Ok(("words".into(), job.lang.clone().unwrap_or_else(|| "en".into())))
    }

    fn detect(&self, pcm: &[f32]) -> Option<Tongue> {
        self.checks.lock().unwrap().push(pcm.len());
        self.script.lock().unwrap().pop_front().flatten()
    }
}

fn collector() -> (Sink, mpsc::Receiver<()>, Arc<Mutex<Vec<SessionEvent>>>) {
    let events = Arc::new(Mutex::new(Vec::new()));
    let (tx, closed) = mpsc::channel();
    let store = Arc::clone(&events);
    let sink: Sink = Arc::new(move |e| {
        let done = matches!(e, SessionEvent::Closed { .. });
        store.lock().unwrap().push(e);
        if done {
            let _ = tx.send(());
        }
    });
    (sink, closed, events)
}

/// A conversation's listener: the page says `en`; the early decode is on, as in the app.
fn config(listen: bool) -> SessionConfig {
    let mut cfg = SessionConfig::new(1, Arc::new(AtomicU32::new(1)), Some("en".into()), String::new());
    cfg.interims = false;
    cfg.vad.hangover = 20;
    cfg.vad.early = 10;
    cfg.listen = listen.then(Listen::default);
    cfg
}

fn run(cfg: SessionConfig, tr: &Arc<Scripted>, audio: &[f32]) -> Arc<Mutex<Vec<SessionEvent>>> {
    let (sink, closed, events) = collector();
    let h: SessionHandle = spawn(cfg, tr.clone(), sink);
    for c in audio.chunks(1600) {
        h.feed(c.to_vec());
    }
    h.stop();
    closed.recv_timeout(Duration::from_secs(10)).expect("Closed");
    events
}

fn finals(events: &Mutex<Vec<SessionEvent>>) -> usize {
    events.lock().unwrap().iter().filter(|e| matches!(e, SessionEvent::Final { .. })).count()
}

#[test]
fn a_long_piece_heard_as_the_other_language_is_decoded_in_it_and_the_next_short_piece_inherits_it() {
    let tr = Scripted::new(vec![tongue(0.9, 0.02)]);
    // A 3 s piece, then a 1 s piece in the same conversation.
    let ev = run(config(true), &tr, &[room(0.5), tone(3.0), room(1.0), tone(1.0), room(1.0)].concat());
    assert_eq!(finals(&ev), 2);
    let checks = tr.checks();
    assert_eq!(checks.len(), 1, "one check, on the first piece; the second one inherits: {checks:?}");
    assert!((24_000..36_000).contains(&checks[0]), "it ran while the person was still speaking, at 1.5 s: {checks:?}");
    let langs = tr.langs();
    assert!(langs.len() >= 3, "an early decode and a final for each piece: {langs:?}");
    assert!(langs.iter().all(|l| l.as_deref() == Some("ar")), "early and final decodes are all forced to the new language: {langs:?}");
}

#[test]
fn a_thin_margin_changes_nothing() {
    let tr = Scripted::new(vec![tongue(0.7, 0.3)]);
    run(config(true), &tr, &[room(0.5), tone(3.0), room(1.0)].concat());
    assert!(tr.langs().iter().all(|l| l.as_deref() == Some("en")), "{:?}", tr.langs());
}

#[test]
fn an_unconfirmed_conversation_checks_a_short_first_piece_once_at_its_close() {
    let tr = Scripted::new(vec![tongue(0.02, 0.9), tongue(0.02, 0.9)]);
    // A 1 s piece (about 22 000 samples with its edges): under 1.5 s, over the 1 s minimum.
    let ev = run(config(true), &tr, &[room(0.5), tone(1.0), room(1.0)].concat());
    assert_eq!(finals(&ev), 1);
    assert_eq!(tr.checks().len(), 1, "once, though the piece has an early decode and a final");
    // The first check confirmed `en`: later short pieces are not checked.
    let tr = Scripted::new(vec![tongue(0.02, 0.9), tongue(0.02, 0.9)]);
    run(config(true), &tr, &[room(0.5), tone(1.0), room(1.0), tone(1.0), room(1.0), tone(1.0), room(1.0)].concat());
    assert_eq!(tr.checks().len(), 1, "after a confirmation short pieces inherit: {:?}", tr.checks());
}

#[test]
fn a_thin_check_confirms_nothing_so_the_next_short_piece_is_checked_again() {
    let tr = Scripted::new(vec![tongue(0.6, 0.4), tongue(0.02, 0.9)]);
    run(config(true), &tr, &[room(0.5), tone(1.0), room(1.0), tone(1.0), room(1.0), tone(1.0), room(1.0)].concat());
    assert_eq!(tr.checks().len(), 2, "the second piece confirmed `en`, the third inherits: {:?}", tr.checks());
}

#[test]
fn a_piece_under_the_minimum_is_never_checked() {
    let tr = Scripted::new(vec![tongue(0.9, 0.02)]);
    // 0.4 s of speech with its edges is 12 800 samples.
    run(config(true), &tr, &[room(0.5), tone(0.4), room(1.0)].concat());
    assert!(tr.checks().is_empty(), "{:?}", tr.checks());
    assert_eq!(tr.langs()[0].as_deref(), Some("en"), "it inherits the page's language");
}

/// 1.2 s of speech, a break of 700 ms (past the 500 ms hangover, inside the 900 ms hold), then 1 s more.
fn broken_in_two() -> Vec<f32> {
    [room(0.5), tone(1.2), room(0.7), tone(1.0), room(1.2)].concat()
}

#[test]
fn a_piece_held_through_a_break_is_checked_once() {
    // Heard neither, so nothing is ever confirmed: only the one-check-a-piece rule keeps a later decode from checking again.
    // The first part (about 1.4 s with its edge) is checked at its early decode; after the break the piece grows past 1.5 s.
    let link = Arc::new(HoldLink::default());
    let tr = Scripted::holding(vec![None, None, None], &link);
    let mut cfg = config(true);
    cfg.hold = Some(link);
    let ev = run(cfg, &tr, &broken_in_two());
    assert_eq!(finals(&ev), 1, "the hold carried the piece through the break");
    assert_eq!(tr.checks().len(), 1, "{:?}", tr.checks());
}

#[test]
fn the_same_audio_without_a_hold_is_two_pieces_and_two_checks() {
    let tr = Scripted::new(vec![None, None, None]);
    let ev = run(config(true), &tr, &broken_in_two());
    assert_eq!(finals(&ev), 2, "a 700 ms break closes the piece at 500 ms");
    assert_eq!(tr.checks().len(), 2, "one a piece: {:?}", tr.checks());
}

#[test]
fn dictation_never_asks_for_a_check() {
    let tr = Scripted::new(vec![tongue(0.9, 0.02)]);
    let mut cfg = config(false);
    cfg.hint = None;
    let ev = run(cfg, &tr, &[room(0.5), tone(4.0), room(1.0), tone(1.0), room(1.0)].concat());
    assert_eq!(finals(&ev), 2);
    assert_eq!(tr.checks().len(), 0);
    let jobs = tr.jobs.lock().unwrap();
    assert!(jobs.iter().any(|j| j.detect), "dictation still detects the old way");
}
