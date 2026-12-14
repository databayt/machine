//! The acknowledgement through the whole actor: it plays first when the reply is slow, never when the reply is quick.
use super::*;

/// Acks are 2 samples of 9, a spoken sentence takes `delay` and is 3 samples.
struct Voice {
    delay: Duration,
}

impl Speaker for Voice {
    fn speak(&self, sentence: &str, _lang: &str) -> Result<Speech, String> {
        if ["Mm.", "Okay.", "طيب.", "أيوه."].contains(&sentence) {
            return Ok(Speech { pcm: vec![9, 9], sample_rate: 24_000 });
        }
        std::thread::sleep(self.delay);
        Ok(Speech { pcm: vec![1, 2, 3], sample_rate: 24_000 })
    }
}

/// (turn, seq, is the ack) of every audio the page was sent.
fn audio(r: &[ConverseEvent]) -> Vec<(u32, u32, bool)> {
    r.iter()
        .filter_map(|e| match e {
            ConverseEvent::ReplyAudio { turn, seq, pcm, .. } => {
                let bytes = base64::engine::general_purpose::STANDARD.decode(pcm).unwrap();
                Some((*turn, *seq, bytes.len() == 4))
            }
            _ => None,
        })
        .collect()
}

fn run(delay: u64) -> Vec<ConverseEvent> {
    let events = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&events);
    let sink: ConverseSink = Arc::new(move |e| store.lock().unwrap().push(e));
    let mut cfg = ConverseConfig::new(1, Arc::new(AtomicU32::new(1)), Some("en".into()), String::new());
    cfg.session.interims = false;
    cfg.ack = true;
    let h = spawn(cfg, FakeTr::new("en"), FakeBrain::says("Hello there."), Arc::new(Voice { delay: Duration::from_millis(delay) }), sink);
    for c in utterance().chunks(1600) {
        h.feed(c.to_vec());
    }
    let end = Instant::now() + Duration::from_secs(10);
    while !events.lock().unwrap().iter().any(|e| matches!(e, ConverseEvent::ReplyDone { .. })) {
        assert!(Instant::now() < end, "no reply");
        std::thread::sleep(Duration::from_millis(5));
    }
    std::thread::sleep(Duration::from_millis(900));
    h.stop();
    events.lock().unwrap().clone()
}

#[test]
fn a_slow_reply_is_preceded_by_the_ack_as_seq_0_and_its_own_sentences_follow() {
    assert_eq!(audio(&run(2500)), [(1, 0, true), (1, 1, false)]);
}

#[test]
fn a_reply_whose_first_sentence_comes_before_the_wait_is_over_is_never_acked() {
    assert_eq!(audio(&run(20)), [(1, 0, false)]);
}
