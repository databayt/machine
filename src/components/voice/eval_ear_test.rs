#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss)]
use std::f32::consts::TAU;

use super::*;
use crate::voice::ear::{Load, Net};

struct Loud;

impl Net for Loud {
    fn windows(&mut self, pcm: &[f32]) -> Option<Vec<f32>> {
        Some(pcm.chunks(512).map(|w| if w.iter().any(|s| s.abs() > 0.2) { 0.9 } else { 0.05 }).collect())
    }
}

fn tone(secs: f32, amp: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| amp * (TAU * 440.0 * i as f32 / 16_000.0).sin()).collect()
}

fn room(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| 0.0015 * ((i % 7) as f32 - 3.0) / 3.0).collect()
}

#[test]
fn the_new_rule_cuts_on_speech_that_goes_on_and_the_old_one_on_any_loud_piece() {
    // Kun is audible all through: a breath-like noise, a short word, a sentence.
    let audio = [room(0.5), tone(1.0, 0.1), room(1.0), tone(0.3, 0.4), room(1.0), tone(1.0, 0.4), room(1.0)].concat();
    let ear = Ear::new(0.006, Box::new(|| Load::Ready(Box::new(Loud))));
    let c = replay(&audio, &[(0, audio.len())], ear);
    assert_eq!((c.old, c.new), (3, 1));
    // Kun silent: nothing is a cut.
    let ear = Ear::new(0.006, Box::new(|| Load::Ready(Box::new(Loud))));
    assert_eq!(replay(&audio, &[], ear), Cuts::default());
}

#[test]
fn a_folder_with_no_recordings_says_so() {
    let dir = tempfile::tempdir().unwrap();
    assert!(table(dir.path()).unwrap_err().contains("no recordings"));
}
