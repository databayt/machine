//! A conversation with the native sound through the whole actor, on a fake device.
use std::sync::{Arc, Mutex};

use super::*;
use crate::voice::sound::{Heard, Sound};

#[derive(Clone, Default)]
struct Fake(Arc<Mutex<Vec<String>>>);

impl Fake {
    fn did(&self) -> Vec<String> {
        self.0.lock().unwrap().clone()
    }
}

impl Sound for Fake {
    fn play(&mut self, speech: Speech) {
        self.0.lock().unwrap().push(format!("play {}", speech.pcm.len()));
    }
    fn stop(&mut self) {
        self.0.lock().unwrap().push("stop".into());
    }
    fn mute(&mut self, on: bool) {
        self.0.lock().unwrap().push(format!("mute {on}"));
    }
}

impl Drop for Fake {
    fn drop(&mut self) {
        self.0.lock().unwrap().push("closed".into());
    }
}

#[test]
fn the_device_plays_the_reply_the_page_is_told_and_speech_stops_it() {
    let r = rig(FakeBrain::new(vec![BrainEvent::Delta("Hello there. ".into()), BrainEvent::Done(ReplySource::Haiku)], false));
    let (did, tell) = (Fake::default(), Arc::new(Mutex::new(None)));
    let (log, ears) = (Fake(Arc::clone(&did.0)), Arc::clone(&tell));
    assert!(r.h.take_sound(move |t| {
        *ears.lock().unwrap() = Some(t);
        Ok(Box::new(log))
    }));
    let say = |h: Heard| (tell.lock().unwrap().as_mut().unwrap())(h);
    let hear = |pcm: Vec<f32>| pcm.chunks(800).for_each(|c| say(Heard::Mic(c.to_vec())));
    hear(utterance());
    let seen = r.wait("the reply", |e| done(e, 1));
    assert!(seen.iter().any(|e| matches!(e, ConverseEvent::ReplyAudio { turn: 1, seq: 0, pcm, .. } if pcm.is_empty())), "the page gets no samples");
    assert_eq!(did.did(), ["mute false", "play 3"]);
    say(Heard::Playing(true));
    say(Heard::Level(0.4));
    r.wait("the level", |e| e.iter().any(|x| matches!(x, ConverseEvent::Output { playing: true, level, .. } if level > &0.3)));
    hear([tone(1.0), room(1.2)].concat());
    r.wait("the cut", |e| barges(e) == [1] && user_finals(e) == 2);
    assert_eq!(did.did()[2], "stop");
    r.h.mute(true);
    r.close();
    let did = did.did();
    assert!(did.contains(&"mute true".to_owned()) && did.last().unwrap() == "closed", "{did:?}");
}

#[test]
fn a_device_that_will_not_open_leaves_the_sound_to_the_page() {
    let r = rig(FakeBrain::says("Fine."));
    assert!(!r.h.take_sound(|_| Err("no microphone".into())));
    r.feed(&utterance());
    let seen = r.wait("the reply", |e| done(e, 1));
    assert!(seen.iter().any(|e| matches!(e, ConverseEvent::ReplyAudio { pcm, .. } if !pcm.is_empty())));
}

/// The real room, by hand: this computer's microphone and speakers, the real speech gate, and a reply of recorded clips.
/// `KUN_ROOM_CLIPS` is a folder of 16 kHz clips, `KUN_ROOM_SECS` how long Kun talks, `KUN_ROOM_OVER` a clip another
/// program plays over Kun every 6 s at volume `KUN_ROOM_LOUD` (a voice that is not in the echo reference, like a person's), `KUN_ROOM_OUT` a file for
/// what was heard. It makes a sound: `cargo test --lib real_room -- --ignored --nocapture`.
#[cfg(feature = "voice")]
#[test]
#[ignore = "opens the microphone and plays through the speakers"]
fn real_room_kun_talks_and_only_a_person_stops_it() {
    struct Clips(Vec<Vec<i16>>, AtomicUsize);
    impl Speaker for Clips {
        fn speak(&self, _: &str, _: &str) -> Result<Speech, String> {
            let n = self.1.fetch_add(1, Ordering::SeqCst);
            Ok(Speech { pcm: self.0[n % self.0.len()].clone(), sample_rate: 16_000 })
        }
    }
    let env = |k: &str| std::env::var(k).ok();
    let read = |p: &std::path::Path| -> Vec<i16> { std::fs::read(p).unwrap()[44..].as_chunks::<2>().0.iter().map(|b| i16::from_le_bytes(*b)).collect() };
    let mut clips: Vec<_> = std::fs::read_dir(env("KUN_ROOM_CLIPS").unwrap()).unwrap().map(|f| f.unwrap().path()).filter(|p| p.extension().is_some_and(|e| e == "wav")).collect();
    clips.sort();
    let clips: Vec<Vec<i16>> = clips.iter().map(|p| read(p)).collect();
    let secs: usize = env("KUN_ROOM_SECS").and_then(|s| s.parse().ok()).unwrap_or(30);
    let turn = || {
        let (mut had, mut n) = (0, 0);
        while had < secs * 16_000 {
            had += clips[n % clips.len()].len();
            n += 1;
        }
        BrainEvent::Delta("One more sentence here. ".repeat(n))
    };
    let events = Arc::new(Mutex::new(Vec::new()));
    let store = Arc::clone(&events);
    let sink: ConverseSink = Arc::new(move |e| store.lock().unwrap().push((Instant::now(), e)));
    let mut cfg = ConverseConfig::new(1, Arc::new(AtomicU32::new(1)), Some("en".into()), String::new());
    cfg.session.interims = false;
    cfg.ear = crate::voice::ear::Slot::of(super::gate(&cfg.session.vad));
    let brain = FakeBrain::new(vec![turn(), BrainEvent::Done(ReplySource::Haiku)], false);
    let tr = FakeTr::new("en");
    let h = spawn(cfg, tr.clone(), brain, Arc::new(Clips(clips.clone(), AtomicUsize::new(0))), sink);
    // The first turn is fed by hand; then the devices take over.
    let asked: Vec<f32> = clips[0].iter().map(|s| f32::from(*s) / 32_768.0).chain(room(1.2)).collect();
    asked.chunks(800).for_each(|c| h.feed(c.to_vec()));
    let kept = Arc::new(Mutex::new(Vec::<f32>::new()));
    let keep = Arc::clone(&kept);
    let took = h.take_sound(move |mut tell| {
        crate::voice::sound::open(Box::new(move |heard| {
            if let Heard::Mic(p) = &heard {
                keep.lock().unwrap().extend(p);
            }
            tell(heard);
        }))
    });
    assert!(took, "the devices did not open");
    let start = Instant::now();
    let mut overs = Vec::new();
    while start.elapsed() < Duration::from_secs(secs as u64) {
        std::thread::sleep(Duration::from_millis(100));
        if let Some(clip) = env("KUN_ROOM_OVER").filter(|_| start.elapsed().as_secs() / 6 > overs.len() as u64) {
            let loud = env("KUN_ROOM_LOUD").unwrap_or_else(|| "1".into());
            overs.push((Instant::now(), std::process::Command::new("afplay").args(["-v", &loud, &clip]).spawn().unwrap()));
        }
    }
    h.stop();
    for (_, player) in &mut overs {
        player.wait().unwrap();
    }
    std::thread::sleep(Duration::from_millis(500));
    let events = events.lock().unwrap();
    let at = |t: Instant| t.saturating_duration_since(start).as_secs_f32();
    let cuts: Vec<f32> = events.iter().filter(|(_, e)| matches!(e, ConverseEvent::BargeIn { .. })).map(|(t, _)| at(*t)).collect();
    let finals = events.iter().filter(|(_, e)| matches!(e, ConverseEvent::UserFinal { .. })).count();
    let spoke = events.iter().filter(|(_, e)| matches!(e, ConverseEvent::Output { playing: true, .. })).count();
    assert!(spoke > 40, "Kun was not heard: {spoke}");
    let kept = kept.lock().unwrap();
    let mut loud: Vec<f32> = kept.chunks(800).map(crate::voice::audio::rms).collect();
    loud.sort_by(f32::total_cmp);
    let p = |q: usize| loud[(loud.len() - 1) * q / 100];
    println!("ROOM {secs} s: cuts at {cuts:?}, finals {finals}, levels {spoke}, others spoke at {:?}", overs.iter().map(|(t, _)| at(*t)).collect::<Vec<_>>());
    // The fake model finds no words in a quiet piece; the real one might. Every piece the gate let through counts.
    println!("ROOM pieces sent to the speech model: {} (the first turn is one)", tr.decodes.lock().unwrap().len());
    println!("ROOM heard {:.1} s, level p50 {:.4} p90 {:.4} p99 {:.4} max {:.4}", kept.len() as f32 / 16_000.0, p(50), p(90), p(99), p(100));
    if let Some(out) = env("KUN_ROOM_OUT") {
        std::fs::write(out, kept.iter().flat_map(|s| s.to_le_bytes()).collect::<Vec<u8>>()).unwrap();
    }
}
