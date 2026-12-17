#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss)]
use std::{
    f32::consts::TAU,
    sync::{Mutex, mpsc},
    time::Duration,
};

use super::{vad::*, *};
use crate::voice::hotwords::PROMPT_MAX_CHARS;

fn tone(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| 0.3 * (TAU * 440.0 * i as f32 / 16_000.0).sin()).collect()
}

/// A quiet room: a faint repeating wobble, well above the dead-mic limit and below speech.
fn room(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| 0.0015 * ((i % 7) as f32 - 3.0) / 3.0).collect()
}

fn run(vad: &mut Vad, pcm: &[f32]) -> Vec<Out> {
    pcm.chunks(1600).flat_map(|c| vad.push(c)).collect()
}

fn pieces(outs: &[Out]) -> Vec<usize> {
    outs.iter().filter_map(|o| if let Out::Piece(p) = o { Some(p.len()) } else { None }).collect()
}

#[test]
fn two_bursts_make_two_pieces_with_the_right_edges() {
    let mut vad = Vad::new(VadConfig::default());
    let audio = [room(1.0), tone(1.0), room(1.0), tone(1.5), room(1.2)].concat();
    let outs = run(&mut vad, &audio);
    let lens = pieces(&outs);
    assert_eq!(lens.len(), 2, "{lens:?}");
    // speech + 200 ms before + 200 ms after, give or take a frame
    let near = |got: usize, secs: f32| (got as f32 - secs * 16_000.0).abs() < 1_600.0;
    assert!(near(lens[0], 1.4), "{lens:?}");
    assert!(near(lens[1], 1.9), "{lens:?}");
    assert!(vad.flush().is_none());
}

#[test]
fn a_blip_is_not_a_piece() {
    let mut vad = Vad::new(VadConfig::default());
    let audio = [room(1.0), tone(0.1), room(2.0)].concat();
    assert_eq!(pieces(&run(&mut vad, &audio)).len(), 0);
}

#[test]
fn a_short_pause_does_not_split_a_piece() {
    let mut vad = Vad::new(VadConfig::default());
    let audio = [room(0.5), tone(1.0), room(0.3), tone(1.0), room(1.0)].concat();
    assert_eq!(pieces(&run(&mut vad, &audio)).len(), 1);
}

#[test]
fn speech_that_never_stops_is_cut_at_25_seconds() {
    let mut vad = Vad::new(VadConfig::default());
    let outs = run(&mut vad, &[room(0.5), tone(30.0)].concat());
    let lens = pieces(&outs);
    assert_eq!(lens.len(), 1);
    assert!(lens[0] >= 25 * 16_000 && lens[0] < 25 * 16_000 + 1_600, "{lens:?}");
    // the rest is still open, and flush hands it out
    let rest = vad.flush().expect("the speech after the cut");
    assert!(rest.len() > 4 * 16_000);
}

#[test]
fn flush_hands_out_the_open_piece_without_the_long_silence() {
    let mut vad = Vad::new(VadConfig::default());
    run(&mut vad, &[room(0.5), tone(1.0), room(0.4)].concat());
    let piece = vad.flush().expect("an open piece");
    assert!(piece.len() < 24_800);
}

#[test]
fn a_dead_mic_raises_silent_once_and_a_quiet_room_never() {
    let mut vad = Vad::new(VadConfig::default());
    let n = |outs: &[Out]| outs.iter().filter(|o| **o == Out::Silent).count();
    assert_eq!(n(&run(&mut vad, &vec![0.0; 16_000 * 5])), 1);
    assert_eq!(n(&run(&mut vad, &tone(0.5))), 0);
    assert_eq!(n(&run(&mut vad, &vec![0.0; 16_000 * 3])), 1, "raised again after sound came back");
    let mut vad = Vad::new(VadConfig::default());
    assert_eq!(n(&run(&mut vad, &room(5.0))), 0);
}

#[test]
fn levels_come_about_twenty_times_a_second() {
    let mut vad = Vad::new(VadConfig::default());
    let levels = run(&mut vad, &tone(1.0)).iter().filter(|o| matches!(o, Out::Level(_))).count();
    assert!((19..=21).contains(&levels), "{levels}");
}

// ───────────── the session, with a mock decoder ─────────────

struct Mock {
    jobs: Mutex<Vec<Job>>,
    final_delay: Duration,
    lang: &'static str,
}

impl Mock {
    fn new(final_delay: Duration) -> Arc<Self> {
        Arc::new(Self { jobs: Mutex::new(Vec::new()), final_delay, lang: "ar" })
    }
    fn finals(&self) -> Vec<Job> {
        self.jobs.lock().unwrap().iter().filter(|j| !j.draft).cloned().collect()
    }
}

impl Transcriber for Mock {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        let n = {
            let mut jobs = self.jobs.lock().unwrap();
            jobs.push(job.clone());
            jobs.iter().filter(|j| !j.draft).count()
        };
        if job.draft {
            return Ok(("partial words".into(), self.lang.into()));
        }
        std::thread::sleep(self.final_delay);
        Ok((format!("piece {n}"), self.lang.into()))
    }
}

struct Collected {
    events: Arc<Mutex<Vec<SessionEvent>>>,
    closed: mpsc::Receiver<()>,
    sink: Sink,
}

fn collector() -> Collected {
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
    Collected { events, closed, sink }
}

impl Collected {
    fn wait(&self) {
        self.closed.recv_timeout(Duration::from_secs(10)).expect("Closed");
    }
    /// Everything but the level meter.
    fn seen(&self) -> Vec<SessionEvent> {
        self.events.lock().unwrap().iter().filter(|e| !matches!(e, SessionEvent::Level { .. })).cloned().collect()
    }
}

fn config(id: u32, hint: Option<&str>) -> SessionConfig {
    let mut cfg = SessionConfig::new(id, Arc::new(AtomicU32::new(id)), hint.map(str::to_owned), "Names and terms: kun.".into());
    cfg.interims = false;
    cfg
}

fn feed(h: &SessionHandle, pcm: &[f32]) {
    for c in pcm.chunks(1600) {
        h.feed(c.to_vec());
    }
}

#[test]
fn pieces_are_finalized_at_pauses_in_order_and_stop_flushes_the_last() {
    let (mock, got) = (Mock::new(Duration::ZERO), collector());
    let h = spawn(config(1, Some("ar")), mock.clone(), got.sink.clone());
    feed(&h, &[room(0.5), tone(1.0), room(1.0), tone(1.0), room(0.3)].concat());
    h.stop();
    got.wait();
    let kinds: Vec<_> = got.seen().into_iter().map(|e| match e {
        SessionEvent::Final { seq, text, .. } => format!("final {seq} {text}"),
        SessionEvent::Endpoint { .. } => "endpoint".into(),
        SessionEvent::Closed { .. } => "closed".into(),
        other => format!("{other:?}"),
    }).collect();
    assert_eq!(kinds, ["final 0 piece 1", "endpoint", "final 1 piece 2", "endpoint", "closed"]);
    assert_eq!(mock.finals().len(), 2, "a finished piece never runs again");
}

#[test]
fn the_language_is_locked_by_the_first_long_piece_and_forced_after() {
    let (mock, got) = (Mock::new(Duration::ZERO), collector());
    let h = spawn(config(1, None), mock.clone(), got.sink.clone());
    // 1 s piece (too short to lock), 4 s piece (locks), 1 s piece (forced)
    feed(&h, &[room(0.5), tone(1.0), room(1.0), tone(4.0), room(1.0), tone(1.0), room(1.0)].concat());
    h.stop();
    got.wait();
    let jobs = mock.finals();
    assert_eq!(jobs.len(), 3);
    assert!(jobs[0].lang.is_none() && !jobs[0].detect, "short first piece: listen, do not lock");
    assert!(jobs[1].lang.is_none() && jobs[1].detect, "first long piece detects");
    assert_eq!(jobs[2].lang.as_deref(), Some("ar"));
    assert!(!jobs[2].detect);
}

#[test]
fn a_hint_is_forced_from_the_first_piece() {
    let (mock, got) = (Mock::new(Duration::ZERO), collector());
    let h = spawn(config(1, Some("en")), mock.clone(), got.sink.clone());
    feed(&h, &[room(0.5), tone(4.0), room(1.0)].concat());
    h.stop();
    got.wait();
    let jobs = mock.finals();
    assert_eq!(jobs[0].lang.as_deref(), Some("en"));
    assert!(!jobs[0].detect);
}

#[test]
fn the_next_piece_is_prompted_with_the_hotwords_and_the_text_so_far() {
    let (mock, got) = (Mock::new(Duration::ZERO), collector());
    let h = spawn(config(1, Some("ar")), mock.clone(), got.sink.clone());
    feed(&h, &[room(0.5), tone(1.0), room(1.0), tone(1.0), room(1.0)].concat());
    h.stop();
    got.wait();
    let jobs = mock.finals();
    assert_eq!(jobs[0].prompt, "Names and terms: kun.");
    assert_eq!(jobs[1].prompt, "Names and terms: kun. piece 1");
}

#[test]
fn events_of_a_stale_session_are_dropped() {
    let (mock, got) = (Mock::new(Duration::ZERO), collector());
    // session 1 runs while the current id is already 2
    let mut cfg = config(1, Some("ar"));
    cfg.active = Arc::new(AtomicU32::new(2));
    let h = spawn(cfg, mock, got.sink.clone());
    feed(&h, &[room(0.5), tone(1.0), room(1.0)].concat());
    h.stop();
    std::thread::sleep(Duration::from_millis(300));
    assert!(got.events.lock().unwrap().is_empty());
}

#[test]
fn starting_a_session_cancels_the_one_before_and_drops_its_audio() {
    let (mock, a, b) = (Mock::new(Duration::ZERO), collector(), collector());
    let slot = Slot::default();
    let first = slot.start(|id, active| spawn(SessionConfig::new(id, active, Some("ar".into()), String::new()), mock.clone(), a.sink.clone()));
    let second = slot.start(|id, active| spawn(SessionConfig::new(id, active, Some("ar".into()), String::new()), mock.clone(), b.sink.clone()));
    assert_ne!(first, second);
    slot.feed(first, [room(0.5), tone(1.0), room(1.0)].concat());
    slot.stop(first);
    slot.feed(second, [room(0.5), tone(1.0), room(1.0)].concat());
    slot.stop(second);
    b.wait();
    assert!(a.events.lock().unwrap().is_empty());
    assert!(b.seen().iter().any(|e| matches!(e, SessionEvent::Final { session, .. } if *session == second)));
}

#[test]
fn cancel_drops_everything() {
    let (mock, got) = (Mock::new(Duration::ZERO), collector());
    let h = spawn(config(1, Some("ar")), mock, got.sink.clone());
    feed(&h, &[room(0.5), tone(1.0), room(1.0)].concat());
    h.cancel();
    h.stop();
    std::thread::sleep(Duration::from_millis(300));
    assert!(got.seen().iter().all(|e| !matches!(e, SessionEvent::Final { .. } | SessionEvent::Closed { .. })));
}

#[test]
fn a_last_piece_that_takes_too_long_is_replaced_by_the_last_interim() {
    let (mock, got) = (Mock::new(Duration::from_secs(3)), collector());
    let mut cfg = config(1, Some("ar"));
    cfg.interims = true;
    cfg.safety = Duration::from_millis(300);
    let h = spawn(cfg, mock, got.sink.clone());
    feed(&h, &[room(0.3), tone(2.0)].concat());
    h.stop();
    let started = std::time::Instant::now();
    got.wait();
    assert!(started.elapsed() < Duration::from_secs(2), "did not wait for the slow decode");
    let seen = got.seen();
    assert!(seen.iter().any(|e| matches!(e, SessionEvent::Interim { text, .. } if text == "partial words")));
    assert!(seen.iter().any(|e| matches!(e, SessionEvent::Final { text, .. } if text == "partial words")));
}

#[test]
fn a_dead_mic_reaches_the_page_as_silent_input() {
    let (mock, got) = (Mock::new(Duration::ZERO), collector());
    let h = spawn(config(1, Some("ar")), mock, got.sink.clone());
    feed(&h, &vec![0.0; 16_000 * 3]);
    h.stop();
    got.wait();
    assert!(got.seen().contains(&SessionEvent::SilentInput { session: 1 }));
}

#[test]
fn the_prompt_keeps_the_hotwords_and_the_newest_text_within_the_limit() {
    assert_eq!(compose_prompt("", ""), "");
    assert_eq!(compose_prompt("Names: a.", ""), "Names: a.");
    assert_eq!(compose_prompt("", " hello "), "hello");
    assert_eq!(compose_prompt("Names: a.", "hello"), "Names: a. hello");
    let long = "x".repeat(2_000) + "END";
    let p = compose_prompt("Names: a.", &long);
    assert_eq!(p.chars().count(), PROMPT_MAX_CHARS);
    assert!(p.starts_with("Names: a. ") && p.ends_with("END"));
}

/// Counts the 3 s windows the voice learner is asked to print.
struct Count(Arc<std::sync::atomic::AtomicUsize>);

impl crate::voice::ear::who::Embed for Count {
    fn embed(&self, _pcm: &[f32]) -> Option<crate::voice::ear::learn::Voice> {
        self.0.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        crate::voice::ear::learn::Voice::from_slice(&[1.0, 0.0])
    }
}

#[test]
fn a_dictation_gives_its_long_pieces_to_the_voice_learner_both_at_a_pause_and_at_stop() {
    use crate::voice::ear::{
        learn::Source,
        who::{Config, Found, Who},
    };
    let dir = tempfile::tempdir().unwrap();
    let calls = Arc::new(std::sync::atomic::AtomicUsize::new(0));
    let c = calls.clone();
    let who = Who::spawn(Config { dir: dir.path().to_owned(), model: "m".into(), on: true, loader: Box::new(move || Found::Ready(Box::new(Count(c.clone())))) });
    let (mock, got) = (Mock::new(Duration::ZERO), collector());
    let mut cfg = config(1, Some("en"));
    cfg.who = Some(who.feed(Source::Dictation, None));
    let h = spawn(cfg, mock, got.sink.clone());
    // 4 s then a pause (closed at the pause), 1 s (too short), then 4 s still open at stop (closed by the flush).
    feed(&h, &[room(0.5), tone(4.0), room(1.0), tone(1.0), room(1.0), tone(4.0)].concat());
    h.stop();
    got.wait();
    who.settle();
    assert_eq!(calls.load(std::sync::atomic::Ordering::SeqCst), 2);
}

// ───────────── how far behind the listener is ─────────────

/// Two pieces fed in one burst, the way a replay does; the decoder takes `delay` for each.
fn behind_of_two_pieces(delay: Duration) -> Vec<Duration> {
    let (mock, got) = (Mock::new(delay), collector());
    let h = spawn(config(1, Some("en")), mock.clone(), got.sink.clone());
    feed(&h, &[room(0.5), tone(1.0), room(1.0), tone(1.0), room(1.0)].concat());
    h.stop();
    got.wait();
    mock.finals().iter().map(|j| j.behind).collect()
}

#[test]
fn the_listener_is_not_behind_when_the_decoder_is_fast() {
    let behind = behind_of_two_pieces(Duration::ZERO);
    assert_eq!(behind.len(), 2);
    assert!(behind.iter().all(|b| *b < Duration::from_millis(150)), "{behind:?}");
}

#[test]
fn a_slow_decode_puts_the_next_job_behind_by_about_its_length() {
    let behind = behind_of_two_pieces(Duration::from_millis(300));
    assert_eq!(behind.len(), 2);
    assert!(behind[1] >= Duration::from_millis(200), "{behind:?}");
}

// ───────────── stop the queue growing ─────────────

/// A conversation's decoder: the first early decode takes `stall`, and the language check answers from `tongue`.
struct Stalls {
    jobs: Mutex<Vec<Job>>,
    stall: Duration,
    stalled: AtomicBool,
    checks: AtomicU32,
    tongue: Option<crate::voice::engine::Tongue>,
}

impl Stalls {
    fn new(stall: Duration, tongue: Option<crate::voice::engine::Tongue>) -> Arc<Self> {
        Arc::new(Self { jobs: Mutex::new(Vec::new()), stall, stalled: AtomicBool::new(false), checks: AtomicU32::new(0), tongue })
    }
    fn early(&self) -> Vec<Job> {
        self.jobs.lock().unwrap().iter().filter(|j| j.early.is_some()).cloned().collect()
    }
}

impl Transcriber for Stalls {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        let n = {
            let mut jobs = self.jobs.lock().unwrap();
            jobs.push(job.clone());
            jobs.iter().filter(|j| j.early.is_none()).count()
        };
        if job.early.is_some() && !self.stalled.swap(true, Ordering::SeqCst) {
            std::thread::sleep(self.stall);
        }
        Ok((format!("piece {n}"), "en".into()))
    }

    fn detect(&self, _: &[f32]) -> Option<crate::voice::engine::Tongue> {
        self.checks.fetch_add(1, Ordering::SeqCst);
        self.tongue
    }
}

fn listening(id: u32) -> SessionConfig {
    crate::voice::converse::session_config(id, Arc::new(AtomicU32::new(id)), Some("en".into()), String::new())
}

/// Feeds `pcm` as fast as it is given (a replay) or at the speed of speech (the microphone).
fn feed_at(h: &SessionHandle, pcm: &[f32], real_time: bool) {
    let start = std::time::Instant::now();
    for (i, c) in pcm.chunks(1600).enumerate() {
        if real_time {
            std::thread::sleep((start + Duration::from_millis(100 * (i as u64 + 1))).saturating_duration_since(std::time::Instant::now()));
        }
        h.feed(c.to_vec());
    }
}

#[test]
fn after_a_stall_the_stale_early_decode_is_skipped_every_piece_still_gets_its_final_and_the_lag_closes() {
    let (tr, got) = (Stalls::new(Duration::from_secs(3), None), collector());
    let h = spawn(listening(1), tr.clone(), got.sink.clone());
    // Three pieces, each a second of speech and a pause longer than the close; the first early decode stalls for 3 s.
    let piece = [tone(1.0), room(1.5)].concat();
    feed_at(&h, &[room(0.3), piece.clone(), piece.clone(), piece].concat(), true);
    h.stop();
    got.wait();
    let finals: Vec<String> = got.seen().into_iter().filter_map(|e| if let SessionEvent::Final { text, .. } = e { Some(text) } else { None }).collect();
    assert_eq!(finals, ["piece 1", "piece 2", "piece 3"], "every piece, in order");
    let early = tr.early();
    assert_eq!(early.len(), 2, "the second piece's early decode was stale and skipped: {:?}", early.iter().map(|j| j.behind).collect::<Vec<_>>());
    assert!(early.iter().all(|j| j.behind < Duration::from_millis(300)), "no early decode ran on stale audio");
    let last = tr.jobs.lock().unwrap().last().cloned().unwrap();
    assert!(last.behind < Duration::from_millis(250), "the listener caught up: {:?}", last.behind);
}

/// Two pieces in a burst; the first early decode takes 400 ms, so everything after it is stale.
fn checks_when_behind(tongue: Option<crate::voice::engine::Tongue>) -> (u32, usize) {
    let (tr, got) = (Stalls::new(Duration::from_millis(400), tongue), collector());
    let h = spawn(listening(1), tr.clone(), got.sink.clone());
    let piece = [tone(1.0), room(1.5)].concat();
    feed_at(&h, &[room(0.3), piece.clone(), piece].concat(), false);
    h.stop();
    got.wait();
    (tr.checks.load(Ordering::SeqCst), tr.early().len())
}

#[test]
fn behind_the_language_is_checked_when_not_confirmed_and_not_when_confirmed() {
    let en = Some(crate::voice::engine::Tongue { ar: 0.02, en: 0.9 });
    assert_eq!(checks_when_behind(None), (2, 1), "unconfirmed: both pieces are checked, the stale early decode is not run");
    assert_eq!(checks_when_behind(en), (1, 1), "confirmed by the first piece: the second is not checked while behind");
}
