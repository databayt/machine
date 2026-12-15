#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss)]
use std::f32::consts::TAU;

use super::*;

fn tone(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| 0.3 * (TAU * 440.0 * i as f32 / 16_000.0).sin()).collect()
}

fn room(secs: f32) -> Vec<f32> {
    (0..(secs * 16_000.0) as usize).map(|i| 0.0015 * ((i % 7) as f32 - 3.0) / 3.0).collect()
}

fn vad() -> Vad {
    Vad::new(VadConfig { hangover: 20, early: 10, ..VadConfig::default() })
}

/// Feeds one frame at a time (`hold` is asked for after a given frame); returns the quiet frames seen when a piece closed.
fn quiet_frames_at_close(v: &mut Vad, audio: &[f32], mut hold_after_quiet: Option<usize>) -> Vec<usize> {
    let (mut quiet, mut closes, mut spoke) = (0, Vec::new(), false);
    for frame in audio.chunks(FRAME) {
        let loud = frame.iter().map(|s| s * s).sum::<f32>() / FRAME as f32 > 0.0036;
        quiet = if loud { 0 } else { quiet + 1 };
        spoke |= loud;
        for out in v.push(frame) {
            if matches!(out, Out::Piece(_)) {
                closes.push(quiet);
            }
        }
        if spoke && hold_after_quiet == Some(quiet) {
            hold_after_quiet = None; // asked once, for the first piece
            v.hold(36);
        }
    }
    closes
}

#[test]
fn a_hold_extends_the_close_to_900_ms_for_that_piece_and_the_next_piece_is_back_to_500() {
    let mut v = vad();
    let audio = [room(0.5), tone(1.0), room(1.5), tone(1.0), room(1.5)].concat();
    assert_eq!(quiet_frames_at_close(&mut v, &audio[..], Some(10)), [36, 20], "36 frames = 900 ms, then the plain 20 = 500 ms");
}

#[test]
fn without_a_hold_the_close_is_at_500_ms() {
    let audio = [room(0.5), tone(1.0), room(1.5)].concat();
    assert_eq!(quiet_frames_at_close(&mut vad(), &audio, None), [20]);
}

#[test]
fn a_hold_is_used_once_per_piece_and_a_late_one_is_ignored() {
    let mut v = vad();
    // Asked at 10 quiet frames, again at 12: the second changes nothing.
    let audio = [room(0.5), tone(1.0), room(0.25)].concat();
    let _ = v.push(&audio);
    v.hold(36);
    v.hold(60);
    let outs = v.push(&room(0.5));
    assert!(!outs.iter().any(|o| matches!(o, Out::Piece(_))), "still open at 10 + 20 quiet frames");
    assert!(v.push(&room(0.3)).iter().any(|o| matches!(o, Out::Piece(_))), "closed at 36");
    // The piece is already closed at 20 quiet frames: a hold then has nothing to hold.
    let mut late = vad();
    let _ = late.push(&[room(0.5), tone(1.0), room(0.6)].concat());
    late.hold(36);
    assert!(late.current().is_none());
}

#[test]
fn speech_inside_the_extra_pause_continues_the_piece_and_the_pause_after_it_is_plain() {
    let mut v = vad();
    let audio = [room(0.5), tone(1.0), room(0.6), tone(0.5), room(1.5)].concat();
    let closes = quiet_frames_at_close(&mut v, &audio, Some(10));
    assert_eq!(closes, [20], "one piece, closed by a plain 500 ms pause");
    assert_eq!(v.merged(), 1, "a detector without the hold would have closed two pieces");
}

#[test]
fn a_resumed_blip_is_not_a_merge() {
    let mut v = vad();
    let audio = [room(0.5), tone(1.0), room(0.6), tone(0.05), room(1.5)].concat();
    let _ = quiet_frames_at_close(&mut v, &audio, Some(10));
    assert_eq!(v.merged(), 0);
}

fn drive(v: &mut Vad, audio: &[f32], marks: Option<Mark>) -> Vec<Out> {
    audio.chunks(1_600).flat_map(|c| if let Some(m) = marks { v.push_marked(c, &vec![m; c.len() / FRAME]) } else { v.push(c) }).collect()
}

#[test]
fn unjudged_marks_change_nothing() {
    let audio = [room(0.5), tone(1.0), room(1.0), tone(0.5), room(1.0)].concat();
    let (mut plain, mut marked) = (vad(), vad());
    let (a, b) = (drive(&mut plain, &audio, None), drive(&mut marked, &audio, Some(Mark::Unjudged)));
    assert_eq!(a, b);
    assert_eq!((plain.loud(), plain.floor().to_bits(), plain.merged()), (marked.loud(), marked.floor().to_bits(), marked.merged()));
    // A missing or short marks slice is unjudged.
    let mut short = vad();
    short.push_marked(&audio, &[]);
    assert_eq!(short.loud(), plain.loud());
}

#[test]
fn a_loud_frame_that_is_not_speech_is_not_loud_and_lifts_the_floor_like_noise() {
    let mut v = vad();
    let _ = drive(&mut v, &room(0.5), None);
    let before = v.floor();
    let outs = drive(&mut v, &tone(0.5), Some(Mark::Noise));
    assert_eq!(v.loud(), 0);
    assert!(!outs.iter().any(|o| matches!(o, Out::Piece(_))) && v.current().is_none());
    assert!(v.floor() > before * 10.0, "the room got louder: {} to {}", before, v.floor());
}

#[test]
fn a_run_of_loud_frames_survives_gaps_of_three_and_no_more() {
    let frames = |loud: usize, quiet: usize| [tone(0.025 * loud as f32), room(0.025 * quiet as f32)].concat();
    let mut v = vad();
    let _ = v.push(&[frames(5, 3), frames(5, 3), frames(5, 0)].concat());
    assert_eq!(v.take_peak(), 15, "gaps of three do not end the run");
    let _ = v.push(&frames(0, 8));
    let _ = v.take_peak();
    let _ = v.push(&[frames(5, 4), frames(5, 0)].concat());
    assert_eq!(v.take_peak(), 5, "a gap of four does");
}

#[test]
fn a_soft_voice_in_a_loud_room_is_heard_once_the_gate_calls_it_speech() {
    let soft = |secs: f32| tone(secs).into_iter().map(|s| s * 0.15).collect::<Vec<f32>>();
    let mut after_noise = [vad(), vad()];
    for v in &mut after_noise {
        let _ = drive(v, &tone(5.0), Some(Mark::Noise));
    }
    let [plain, gated] = &mut after_noise;
    let _ = drive(plain, &soft(1.0), Some(Mark::Unjudged));
    let _ = drive(gated, &soft(1.0), Some(Mark::Speech));
    assert_eq!((plain.loud(), gated.loud()), (0, 40), "under three times the room, over the room");
}
