//! A piece that trails off is waited for through the whole actor (`converse_hold.rs`).
use super::*;

/// "I want to check, um" for a short piece, a finished sentence for a long one.
struct Trailing;

impl Transcriber for Trailing {
    fn transcribe(&self, job: &Job) -> Result<(String, String), VoiceError> {
        if job.draft || job.pcm.iter().fold(0.0_f32, |p, s| p.max(s.abs())) < 0.2 {
            return Ok((String::new(), "en".into()));
        }
        let text = if job.pcm.len() < 40_000 { "I want to check, um" } else { "I want to check the sprint." };
        Ok((text.into(), "en".into()))
    }
}

struct Run {
    h: ConverseHandle,
    events: Arc<Mutex<Vec<ConverseEvent>>>,
    brain: Arc<FakeBrain>,
    rows: Arc<Mutex<Vec<TurnRow>>>,
}

fn run() -> Run {
    let events = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&events);
    let sink: ConverseSink = Arc::new(move |e| store.lock().unwrap().push(e));
    let rows = Arc::new(Mutex::new(Vec::new()));
    let log = Arc::clone(&rows);
    let mut cfg = ConverseConfig::new(1, Arc::new(AtomicU32::new(1)), Some("en".into()), String::new());
    cfg.session.interims = false;
    cfg.log = Some(Arc::new(move |r| log.lock().unwrap().push(r)));
    let brain = FakeBrain::says("Fine.");
    let h = spawn(cfg, Arc::new(Trailing), brain.clone(), FakeSpeaker::new(false), sink);
    Run { h, events, brain, rows }
}

impl Run {
    fn feed(&self, pcm: &[f32]) {
        for c in pcm.chunks(1600) {
            self.h.feed(c.to_vec());
        }
    }
    fn finals(&self) -> Vec<String> {
        self.events.lock().unwrap().iter().filter_map(|e| if let ConverseEvent::UserFinal { text, .. } = e { Some(text.clone()) } else { None }).collect()
    }
    fn settle() {
        std::thread::sleep(Duration::from_millis(400));
    }
}

#[test]
fn a_piece_that_trails_off_waits_900_ms_and_starts_no_early_brain() {
    let r = run();
    // Speech, then 700 ms of quiet: the plain 500 ms would have closed it.
    r.feed(&[room(0.5), tone(1.0), room(0.7)].concat());
    Run::settle();
    assert!(r.finals().is_empty(), "still waiting at 700 ms");
    assert!(r.brain.seen.lock().unwrap().is_empty(), "no brain on the words of a thought that is not finished");
    r.feed(&room(0.4));
    let end = Instant::now() + Duration::from_secs(10);
    while r.finals().is_empty() {
        assert!(Instant::now() < end, "the held piece never closed");
        std::thread::sleep(Duration::from_millis(5));
    }
    assert_eq!(r.finals(), ["I want to check, um"]);
    r.h.stop();
}

#[test]
fn speech_that_comes_back_inside_the_hold_joins_the_piece_and_the_turn_log_keeps_its_numbers() {
    let r = run();
    r.feed(&[room(0.5), tone(1.0), room(0.6), tone(1.0), room(1.2)].concat());
    let end = Instant::now() + Duration::from_secs(10);
    while r.finals().is_empty() {
        assert!(Instant::now() < end, "no turn");
        std::thread::sleep(Duration::from_millis(5));
    }
    assert_eq!(r.finals(), ["I want to check the sprint."], "one turn, not two");
    // A second, long utterance: its row must find its own piece.
    r.feed(&[tone(3.0), room(1.2)].concat());
    while r.finals().len() < 2 {
        assert!(Instant::now() < end, "no second turn");
        std::thread::sleep(Duration::from_millis(5));
    }
    Run::settle();
    r.h.stop();
    std::thread::sleep(Duration::from_millis(300));
    let rows = r.rows.lock().unwrap();
    assert_eq!(rows.len(), 2, "{rows:?}");
    assert!(rows.iter().all(|row| !row.forced), "each turn found its piece's own close: {rows:?}");
}
