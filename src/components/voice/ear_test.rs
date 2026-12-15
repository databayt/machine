#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss)]
use std::{
    f32::consts::TAU,
    sync::{Arc, Mutex},
};

use super::*;
use crate::voice::session::vad::{Vad, VadConfig};

/// Says speech where a window is loud (peak over 0.2), and records every call's length.
struct Loud(Arc<Mutex<Vec<usize>>>);

impl Net for Loud {
    fn windows(&mut self, pcm: &[f32]) -> Option<Vec<f32>> {
        self.0.lock().unwrap().push(pcm.len());
        Some(pcm.chunks(WINDOW).map(|w| if w.iter().any(|s| s.abs() > 0.2) { 0.9 } else { 0.1 }).collect())
    }
}

struct Broken;

impl Net for Broken {
    fn windows(&mut self, _: &[f32]) -> Option<Vec<f32>> {
        None
    }
}

fn ear(calls: &Arc<Mutex<Vec<usize>>>) -> Ear {
    let calls = Arc::clone(calls);
    let mut once = Some(calls);
    Ear::new(0.006, Box::new(move || once.take().map_or(Load::Never, |c| Load::Ready(Box::new(Loud(c))))))
}

fn tone(secs: f32, amp: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| amp * (TAU * 440.0 * i as f32 / 16_000.0).sin()).collect()
}

fn room(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| 0.0015 * ((i % 7) as f32 - 3.0) / 3.0).collect()
}

fn all(marks: &[Mark], want: Mark) -> bool {
    marks.iter().all(|m| *m == want)
}

fn marks_in(e: &mut Ear, audio: &[f32], chunk: usize) -> Vec<Mark> {
    audio.chunks(chunk).flat_map(|c| e.push(c)).collect()
}

#[test]
fn one_mark_per_whole_frame_whatever_the_chunking() {
    // The windows are laid from the newest frame back, so a frame at the edge of speech may go either way with the
    // chunking (two frames at most); the count and the core never do.
    let audio = [room(0.3), tone(0.5, 0.4), room(0.3)].concat();
    let calls = Arc::default();
    let whole = marks_in(&mut ear(&calls), &audio, audio.len());
    assert_eq!(whole.len(), audio.len() / FRAME);
    for chunk in [1_600, 1_000, 333, 400] {
        let marks = marks_in(&mut ear(&calls), &audio, chunk);
        assert_eq!(marks.len(), whole.len(), "chunks of {chunk}");
        assert!(all(&marks[..10], Mark::Noise) && all(&marks[14..30], Mark::Speech) && all(&marks[34..], Mark::Noise), "chunks of {chunk}");
    }
}

#[test]
fn the_model_reads_a_tail_in_whole_windows_and_never_a_silent_push() {
    let calls = Arc::default();
    let mut e = ear(&calls);
    marks_in(&mut e, &room(1.0), 1_600);
    assert!(calls.lock().unwrap().is_empty(), "a quiet room never runs the model");
    marks_in(&mut e, &tone(1.0, 0.4), 1_600);
    let lens = calls.lock().unwrap().clone();
    assert!(!lens.is_empty() && lens.iter().all(|n| n % WINDOW == 0 && *n <= TAIL), "{lens:?}");
    assert_eq!(*lens.last().unwrap(), TAIL);
}

#[test]
fn a_loud_frame_among_quiet_ones_is_judged_by_the_model() {
    let calls = Arc::default();
    let mut e = ear(&calls);
    let push = [room(0.075), tone(0.025, 0.4)].concat();
    let marks = e.push(&push);
    assert_eq!((marks.len(), marks[0], marks[3]), (4, Mark::Noise, Mark::Speech));
}

#[test]
fn hysteresis_starts_high_and_stays_low() {
    struct Steps(Vec<f32>);
    impl Net for Steps {
        fn windows(&mut self, pcm: &[f32]) -> Option<Vec<f32>> {
            Some(self.0.iter().copied().cycle().take(pcm.len() / WINDOW).collect())
        }
    }
    // 0.4 between START and STAY: speech only once it was on.
    let mut e = Ear::new(0.0, Box::new(|| Load::Ready(Box::new(Steps(vec![0.4])))));
    assert!(all(&e.push(&tone(0.1, 0.4)), Mark::Noise), "0.4 never opens");
    let mut e = Ear::new(0.0, Box::new(|| Load::Ready(Box::new(Steps(vec![0.9, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4])))));
    assert!(all(&e.push(&tone(0.1, 0.4)), Mark::Speech), "0.9 opens it and 0.4 keeps it");
}

#[test]
fn no_model_a_late_model_and_a_broken_one_never_silence_the_microphone() {
    let audio = tone(0.5, 0.4);
    assert!(all(&marks_in(&mut Ear::off(), &audio, 1_600), Mark::Unjudged));
    let mut waiting = Ear::new(0.006, Box::new(|| Load::Wait));
    assert!(all(&marks_in(&mut waiting, &audio, 1_600), Mark::Unjudged) && !waiting.ready());
    let mut never = Ear::new(0.006, Box::new(|| Load::Never));
    assert!(all(&marks_in(&mut never, &audio, 1_600), Mark::Unjudged));
    let mut broken = Ear::new(0.006, Box::new(|| Load::Ready(Box::new(Broken))));
    assert!(all(&marks_in(&mut broken, &tone(1.0, 0.4), 1_600), Mark::Unjudged));
    assert!(!broken.ready(), "given up after three failed calls");
    // A model that lands later is used from then on.
    let mut tries = 0;
    let mut late = Ear::new(0.006, Box::new(move || { tries += 1; if tries < 2 { Load::Wait } else { Load::Ready(Box::new(Loud(Arc::default()))) } }));
    let marks = marks_in(&mut late, &[tone(2.5, 0.4), room(0.5)].concat(), 1_600);
    assert!(late.ready() && marks[..80].iter().all(|m| *m != Mark::Noise) && marks[marks.len() - 5] == Mark::Noise, "speech, then not");
}

#[test]
fn two_detectors_given_the_same_marks_agree_on_everything_that_is_compared() {
    // Noise the gate refuses, then speech with a pause, in odd chunk sizes.
    let audio = [room(0.4), tone(0.6, 0.1), room(1.0), tone(0.8, 0.4), room(0.7), tone(0.5, 0.4), room(1.2)].concat();
    let marks = marks_in(&mut ear(&Arc::default()), &audio, 1_600);
    let cfg = VadConfig { hangover: 20, ..VadConfig::default() };
    let (mut actors, mut session) = (Vad::new(cfg), Vad::new(VadConfig { early: 10, ..cfg }));
    let (mut a, mut s, mut at) = (Vec::new(), Vec::new(), 0);
    for chunk in audio.chunks(1_600) {
        let m = &marks[at / FRAME..(at + chunk.len()) / FRAME];
        at += chunk.len();
        a.extend(actors.push_marked(chunk, m));
        s.extend(session.push_marked(chunk, m));
    }
    let pieces = |o: &[crate::voice::session::vad::Out]| o.iter().filter(|x| matches!(x, crate::voice::session::vad::Out::Piece(_))).count();
    assert_eq!((actors.loud(), actors.merged(), pieces(&a)), (session.loud(), session.merged(), pieces(&s)));
    assert_eq!(pieces(&a), 2, "the 0.1 noise opened nothing");
}
