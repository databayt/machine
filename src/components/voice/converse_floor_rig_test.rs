//! Kun does not start over the person, through the whole actor (`converse_floor.rs`).
use super::*;

/// A sentence takes 700 ms to voice: room for the person to start again.
struct Slow;

impl Speaker for Slow {
    fn speak(&self, _sentence: &str, _lang: &str) -> Result<Speech, String> {
        std::thread::sleep(Duration::from_millis(700));
        Ok(Speech { pcm: vec![1, 2, 3], sample_rate: 24_000 })
    }
}

fn start(brain: Arc<FakeBrain>) -> (ConverseHandle, Arc<Mutex<Vec<ConverseEvent>>>) {
    let events = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&events);
    let sink: ConverseSink = Arc::new(move |e| store.lock().unwrap().push(e));
    let mut cfg = ConverseConfig::new(1, Arc::new(AtomicU32::new(1)), Some("en".into()), String::new());
    cfg.session.interims = false;
    let h = spawn(cfg, FakeTr::new("en"), brain, Arc::new(Slow), sink);
    feed(&h, &utterance()[..]);
    (h, events)
}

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

fn audio_turns(e: &[ConverseEvent]) -> Vec<u32> {
    e.iter().filter_map(|x| if let ConverseEvent::ReplyAudio { turn, .. } = x { Some(*turn) } else { None }).collect()
}

#[test]
fn a_reply_waits_while_the_person_goes_on_and_their_words_replace_it() {
    let (h, events) = start(FakeBrain::says("Hello there."));
    wait(&events, "the first turn", |e| user_finals(e) == 1);
    feed(&h, &tone(1.0));
    std::thread::sleep(Duration::from_secs(1));
    assert!(audio_turns(&events.lock().unwrap()).is_empty(), "nothing is said over the person");
    feed(&h, &room(1.2));
    wait(&events, "the second reply", |e| !audio_turns(e).is_empty());
    assert_eq!(audio_turns(&events.lock().unwrap()), [2], "the first half's reply was never heard");
}

#[test]
fn a_noise_with_no_words_only_delays_the_reply() {
    let (h, events) = start(FakeBrain::says("Hello there."));
    wait(&events, "the first turn", |e| user_finals(e) == 1);
    feed(&h, &mumble(1.0));
    std::thread::sleep(Duration::from_secs(1));
    assert!(audio_turns(&events.lock().unwrap()).is_empty());
    feed(&h, &room(1.2));
    wait(&events, "the reply", |e| e.iter().any(|x| matches!(x, ConverseEvent::ReplyDone { .. })));
    assert_eq!(audio_turns(&events.lock().unwrap()), [1]);
}
