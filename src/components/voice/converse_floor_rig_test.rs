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

/// One turn, then `over` fed while the reply is audible, then one more turn: the line its cut left behind.
fn cut_by(over: &[f32]) -> serde_json::Value {
    let dir = tempfile::tempdir().unwrap();
    let events = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&events);
    let sink: ConverseSink = Arc::new(move |e| store.lock().unwrap().push(e));
    let mut cfg = ConverseConfig::new(1, Arc::new(AtomicU32::new(1)), Some("en".into()), String::new());
    cfg.notes = Notes::into(dir.path());
    let h = spawn(cfg, FakeTr::new("en"), FakeBrain::says("Question of the day. "), FakeSpeaker::new(false), sink);
    feed(&h, &utterance());
    wait(&events, "the reply", |e| !audio_turns(e).is_empty());
    h.playing(true);
    feed(&h, over);
    wait(&events, "the cut", |e| e.iter().any(|x| matches!(x, ConverseEvent::BargeIn { .. })));
    h.playing(false);
    let before = user_finals(&events.lock().unwrap());
    feed(&h, &utterance());
    wait(&events, "the next turn", |e| user_finals(e) > before);
    h.stop();
    wait(&events, "the end", |e| e.iter().any(|x| matches!(x, ConverseEvent::Closed { .. })));
    let path = dir.path().join("voice-cuts.jsonl");
    let end = Instant::now() + Duration::from_secs(5);
    while !path.exists() && Instant::now() < end {
        std::thread::sleep(Duration::from_millis(5));
    }
    let text = std::fs::read_to_string(path).unwrap();
    assert_eq!(text.lines().count(), 1, "one cut, one line");
    serde_json::from_str(&text).unwrap()
}

#[test]
fn a_cut_by_words_and_a_cut_by_noise_are_told_apart() {
    // The fake speech model hears "question 2": one of the two words is in the reply.
    let spoken = cut_by(&[tone(1.0), room(1.2)].concat());
    assert_eq!((&spoken["words"], &spoken["echo"]), (&true.into(), &50.into()));
    let noise = cut_by(&[mumble(1.0), room(1.2)].concat());
    assert_eq!((&noise["words"], &noise["echo"]), (&false.into(), &0.into()));
}
