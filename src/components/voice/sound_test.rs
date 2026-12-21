//! The engine on a simulated room: a speaker whose sound comes back into the microphone, driven by the real callback code.
#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss)]
use std::{
    f32::consts::TAU,
    sync::{Arc, Mutex, atomic::{AtomicBool, AtomicU32, Ordering}},
};

use rtrb::Producer;

use super::{
    super::wire::{Keep, Output, Wire, rings},
    *,
};

const RATE: u32 = 48_000;
const BLOCK: usize = 480;

/// The device side: what the callbacks own.
struct Card {
    mic: Producer<f32>,
    out: Output,
    wire: Arc<Wire>,
    /// Everything the speaker played.
    said: Vec<f32>,
}

#[derive(Default)]
struct Shared {
    card: Mutex<Option<Card>>,
    opened: AtomicU32,
    other: AtomicBool,
    fail: AtomicBool,
    mic_on: AtomicBool,
}

struct FakeRoom(Arc<Shared>);
struct Held(Arc<Shared>);

impl Keep for Held {
    fn mic(&self, on: bool) {
        self.0.mic_on.store(on, Ordering::SeqCst);
    }
}

impl Room for FakeRoom {
    fn open(&mut self) -> Result<Ports, String> {
        if self.0.fail.load(Ordering::SeqCst) {
            return Err("no microphone".into());
        }
        self.0.opened.fetch_add(1, Ordering::SeqCst);
        rings(RATE, RATE, |mic, out, wire| {
            *self.0.card.lock().unwrap() = Some(Card { mic, out, wire, said: Vec::new() });
            Ok(Box::new(Held(Arc::clone(&self.0))))
        })
    }
    fn changed(&mut self) -> bool {
        self.0.other.swap(false, Ordering::SeqCst)
    }
}

/// An engine with no thread: the test is the clock, 10 ms a step.
struct Bench {
    engine: Engine,
    shared: Arc<Shared>,
    told: Arc<Mutex<Vec<Heard>>>,
    now: Instant,
    seed: u32,
}

impl Bench {
    fn new() -> Self {
        let shared = Arc::new(Shared::default());
        let told = Arc::new(Mutex::new(Vec::new()));
        let store = Arc::clone(&told);
        let mut room = FakeRoom(Arc::clone(&shared));
        let link = Link::new(room.open().unwrap()).unwrap();
        let engine = Engine::new(Box::new(room), link, Box::new(move |h| store.lock().unwrap().push(h)));
        let now = engine.fed;
        Self { engine, shared, told, now, seed: 7 }
    }

    /// 10 ms: the speaker plays, the microphone hears `echo` of it 20 ms late, `voice` and a little noise.
    fn step(&mut self, echo: f32, voice: impl Fn(usize) -> f32) {
        if let Some(card) = self.shared.card.lock().unwrap().as_mut() {
            let from = card.said.len();
            let said = &mut card.said;
            card.out.fill(BLOCK, |_, s| said.push(s));
            for i in from..from + BLOCK {
                self.seed = self.seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                let noise = (self.seed as f32 / u32::MAX as f32 - 0.5) * 0.001;
                let back = i.checked_sub(960).map_or(0.0, |k| card.said[k]);
                let _ = card.mic.push(back * echo + voice(i) + noise);
            }
        }
        self.now += Duration::from_millis(10);
        self.engine.tick(self.now);
    }

    fn mic(&self) -> Vec<f32> {
        self.told.lock().unwrap().iter().filter_map(|h| if let Heard::Mic(p) = h { Some(p.clone()) } else { None }).flatten().collect()
    }

    fn playing(&self) -> Vec<bool> {
        self.told.lock().unwrap().iter().filter_map(|h| if let Heard::Playing(on) = h { Some(*on) } else { None }).collect()
    }

    fn said(&self) -> Vec<f32> {
        self.shared.card.lock().unwrap().as_ref().unwrap().said.clone()
    }
}

/// Speech-like: a voice's pitch and its harmonics, louder and quieter four times a second.
fn speech(secs: f32, rate: u32) -> Speech {
    let n = (secs * rate as f32) as usize;
    let pcm = (0..n).map(|i| {
        let t = i as f32 / rate as f32;
        let pitch = 120.0 + 20.0 * (TAU * 0.7 * t).sin();
        let sum: f32 = (1..18_u8).map(|h| (TAU * pitch * f32::from(h) * t).sin() / f32::from(h)).sum();
        (sum * (0.6 + 0.4 * (TAU * 4.0 * t).sin()) * 5_000.0) as i16
    });
    Speech { pcm: pcm.collect(), sample_rate: rate }
}

fn rms(x: &[f32]) -> f32 {
    crate::voice::audio::rms(x)
}

#[test]
fn a_clip_is_played_once_in_full_at_the_speakers_rate_and_the_edges_are_told() {
    let mut b = Bench::new();
    b.engine.order(Order::Play(speech(0.5, 24_000)));
    b.engine.order(Order::Play(speech(0.5, 22_050)));
    for _ in 0..130 {
        b.step(0.0, |_| 0.0);
    }
    assert_eq!(b.playing(), [true, false]);
    let said = b.said();
    let loud = said.iter().filter(|s| **s != 0.0).count();
    assert!((47_500..=48_100).contains(&loud), "one second in all, no gap and nothing twice: {loud}");
    assert!(b.told.lock().unwrap().iter().any(|h| matches!(h, Heard::Level(l) if *l > 0.05)));
}

#[test]
fn a_tone_keeps_its_shape_through_the_change_of_rate() {
    let mut p = Player::default();
    let tone = |rate: u32, i: usize| (TAU * 1_000.0 * i as f32 / rate as f32).sin() * 0.5;
    p.push(Speech { pcm: (0..2_205).map(|i| (tone(22_050, i) * 32_767.0) as i16).collect(), sample_rate: 22_050 });
    let out: Vec<f32> = std::iter::from_fn(|| p.pull(48_000)).collect();
    assert!(out.len().abs_diff(4_800) <= 1);
    let off = (200..4_500).map(|i| (out[i] - tone(48_000, i)).abs()).fold(0.0, f32::max);
    assert!(off < 0.01, "off by {off}");
}

#[test]
fn a_stop_fades_within_12_ms_and_what_follows_plays_after_it() {
    let mut b = Bench::new();
    b.engine.order(Order::Play(speech(3.0, 24_000)));
    for _ in 0..50 {
        b.step(0.0, |_| 0.0);
    }
    let before = b.said().len();
    b.engine.order(Order::Stop);
    b.engine.order(Order::Play(speech(0.2, 24_000)));
    b.step(0.0, |_| 0.0);
    b.step(0.0, |_| 0.0);
    let said = b.said();
    assert!(rms(&said[before..before + 100]) > 0.005, "it fades, it does not click");
    assert!(said[before + 577..before + 700].iter().all(|s| *s == 0.0), "silent after 12 ms");
    for _ in 0..60 {
        b.step(0.0, |_| 0.0);
    }
    assert!(rms(&b.said()[before + 960..before + 960 + 9_000]) > 0.01, "the next clip is not lost with the cut one");
    assert_eq!(b.playing().last(), Some(&false));
}

#[test]
fn kuns_own_voice_is_taken_out_of_the_microphone_and_a_persons_stays() {
    let mut b = Bench::new();
    b.engine.order(Order::Play(speech(8.0, 24_000)));
    for _ in 0..500 {
        b.step(0.5, |_| 0.0);
    }
    let echo = rms(&b.said()[96_000..]) * 0.5;
    let left = rms(&b.mic()[48_000..]);
    assert!(left < echo / 30.0, "30 dB down at least: {left} of {echo}");
    let from = b.mic().len();
    // A person at the echo's level, on another pitch.
    let person = |i: usize| {
        let t = i as f32 / RATE as f32;
        (1..12_u8).map(|h| (TAU * 210.0 * f32::from(h) * t).sin() / f32::from(h)).sum::<f32>() * echo
    };
    for _ in 0..150 {
        b.step(0.5, person);
    }
    let both = rms(&b.mic()[from + 8_000..]);
    assert!(both > left * 5.0 && both > 0.006, "the person is heard over Kun: {both} against {left}");
}

#[test]
fn another_headset_a_lost_device_and_a_silent_one_are_opened_again_and_the_sentence_goes_on() {
    let mut b = Bench::new();
    b.engine.order(Order::Play(speech(6.0, 24_000)));
    let opened = |b: &Bench| b.shared.opened.load(Ordering::SeqCst);
    for _ in 0..50 {
        b.step(0.0, |_| 0.0);
    }
    b.shared.other.store(true, Ordering::SeqCst);
    for _ in 0..110 {
        b.step(0.0, |_| 0.0);
    }
    assert_eq!(opened(&b), 2, "the system's devices are others");
    assert!(rms(&b.said()) > 0.01, "the rest of the sentence is on the new one");
    b.shared.card.lock().unwrap().as_ref().unwrap().wire.break_off();
    b.shared.fail.store(true, Ordering::SeqCst);
    let from = b.mic().len();
    b.step(0.0, |_| 0.0);
    *b.shared.card.lock().unwrap() = None;
    for _ in 0..200 {
        b.step(0.0, |_| 0.0);
    }
    let gap = &b.mic()[from..];
    assert!(gap.len() > 28_000 && gap[1_000..].iter().all(|s| *s == 0.0), "2 s without a device are 2 s of silence: {}", gap.len());
    b.shared.fail.store(false, Ordering::SeqCst);
    for _ in 0..60 {
        b.step(0.0, |_| 0.0);
    }
    assert_eq!(opened(&b), 3);
}

#[test]
fn a_mute_closes_the_microphone_and_sends_nothing() {
    let mut b = Bench::new();
    b.engine.order(Order::Mute(true));
    assert!(!b.shared.mic_on.load(Ordering::SeqCst));
    for _ in 0..300 {
        b.step(0.0, |_| 0.1);
    }
    assert!(b.mic().is_empty());
    assert_eq!(b.shared.opened.load(Ordering::SeqCst), 1, "a paused microphone is not a lost one");
    b.engine.order(Order::Mute(false));
    b.step(0.0, |_| 0.1);
    assert!(b.shared.mic_on.load(Ordering::SeqCst));
}

#[test]
fn devices_that_will_not_open_are_said_and_a_dropped_sound_ends_its_thread() {
    let shared = Arc::new(Shared::default());
    shared.fail.store(true, Ordering::SeqCst);
    assert_eq!(open(Box::new(FakeRoom(Arc::clone(&shared))), Box::new(|_| {})).err().as_deref(), Some("no microphone"));
    shared.fail.store(false, Ordering::SeqCst);
    let sound = open(Box::new(FakeRoom(Arc::clone(&shared))), Box::new(|_| {})).unwrap();
    assert!(Arc::strong_count(&shared) > 1);
    drop(sound);
    let end = Instant::now() + Duration::from_secs(5);
    while Arc::strong_count(&shared) > 1 {
        assert!(Instant::now() < end, "the engine is still running");
        std::thread::sleep(Duration::from_millis(5));
    }
}
