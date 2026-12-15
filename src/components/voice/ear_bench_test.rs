//! The measurements behind the gate's constants (`EVAL.md`, "The speech gate"). Needs the Silero file in
//! `KUN_MODELS_DIR` and clips in `KUN_VOICE_EVAL` (or `~/.kun/voice-bench`); run with
//! `cargo test --lib ear_bench -- --ignored --nocapture`. It asserts nothing: it prints the numbers.
#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::cast_sign_loss, clippy::print_stdout)]
use std::{path::PathBuf, time::Instant};

use super::*;
use crate::voice::{
    audio, eval,
    session::vad::{Mark, Out, Vad, VadConfig},
};

fn clips() -> Vec<(String, Vec<f32>)> {
    let dir = std::env::var_os("KUN_VOICE_EVAL").map_or_else(|| dirs::home_dir().unwrap().join(".kun/voice-bench"), PathBuf::from);
    let mut wavs: Vec<PathBuf> = std::fs::read_dir(dir).unwrap().filter_map(|e| e.ok().map(|e| e.path())).filter(|p| p.extension().is_some_and(|x| x == "wav")).collect();
    wavs.sort();
    wavs.iter()
        .map(|p| {
            let (pcm, rate) = eval::read_wav(p).unwrap();
            (p.file_stem().unwrap().to_string_lossy().into_owned(), audio::resample_to_16k(&pcm, rate).unwrap())
        })
        .collect()
}

fn model(threads: i32) -> Box<dyn Net> {
    match silero::with_threads(threads)() {
        Load::Ready(n) => n,
        _ => panic!("no silero in KUN_MODELS_DIR"),
    }
}

fn rms(f: &[f32]) -> f32 {
    (f.iter().map(|s| s * s).sum::<f32>() / f.len() as f32).sqrt()
}

/// The marks of one pass over the whole clip, through the same hysteresis (the reference the tail is judged by).
fn whole(net: &mut dyn Net, pcm: &[f32]) -> Vec<Mark> {
    let probs = net.windows(pcm).unwrap();
    let mut on = false;
    (0..pcm.len() / FRAME)
        .map(|k| {
            let p = probs[k * FRAME / WINDOW..=((k + 1) * FRAME - 1) / WINDOW].iter().copied().fold(0.0, f32::max);
            on = p >= if on { STAY } else { START };
            if on { Mark::Speech } else { Mark::Noise }
        })
        .collect()
}

fn marks_with(pcm: &[f32], tail: usize, threads: i32) -> Vec<Mark> {
    let mut ear = Ear::new(0.006, silero::with_threads(threads)).with_tail(tail);
    pcm.chunks(1_600).flat_map(|c| ear.push(c)).collect()
}

fn pieces(pcm: &[f32], marks: Option<&[Mark]>) -> (usize, u64) {
    let mut v = Vad::new(VadConfig { hangover: 20, ..VadConfig::default() });
    let mut n = 0;
    for (i, c) in pcm.chunks(1_600).enumerate() {
        let outs = if let Some(m) = marks { v.push_marked(c, &m[(i * 4).min(m.len())..((i + 1) * 4).min(m.len())]) } else { v.push(c) };
        n += outs.iter().filter(|o| matches!(o, Out::Piece(_))).count();
    }
    n += usize::from(v.flush().is_some());
    (n, v.loud())
}

/// Deterministic noise in -1..1.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
        ((self.0 >> 33) as f32 / 2_147_483_648.0) * 2.0 - 1.0
    }
}

/// `secs` of a noise kind, scaled to an overall RMS.
fn noise(kind: &str, secs: f32, level: f32) -> Vec<f32> {
    let n = (secs * 16_000.0) as usize;
    let mut r = Rng(7);
    let (mut lp, mut hum) = (0.0_f32, 0.0_f32);
    let mut out: Vec<f32> = (0..n)
        .map(|i| {
            let t = i as f32 / 16_000.0;
            match kind {
                // A key click: 8 ms of decaying noise, three a second.
                "clicks" => {
                    let at = (t * 3.0).fract() / 3.0;
                    if at < 0.008 { r.next() * (-at / 0.002).exp() } else { 0.0 }
                }
                // A breath: low-passed noise under a 1.4 s swell.
                "breath" => {
                    lp += 0.1 * (r.next() - lp);
                    lp * (0.5 - 0.5 * (std::f32::consts::TAU * t / 1.4).cos())
                }
                // A fan: a steady 120 Hz hum with broadband hiss.
                _ => {
                    hum = 0.6 * (std::f32::consts::TAU * 120.0 * t).sin() + 0.4 * r.next();
                    hum
                }
            }
        })
        .collect();
    let gain = level / rms(&out).max(1e-9);
    for s in &mut out {
        *s *= gain;
    }
    out
}

#[test]
#[ignore = "needs the speech model and clips on this computer"]
fn ear_bench_tail_length_against_one_pass_over_the_clip() {
    let clips = clips();
    let mut net = model(2);
    println!("\ntail  disagreeing frames of all frames, against one pass over the whole clip");
    for tail in [1_024, 2_048, 4_096, 8_192, 16_384, 32_768] {
        let (mut diff, mut all, mut speech) = (0, 0, 0);
        for (_, pcm) in &clips {
            let whole = whole(net.as_mut(), pcm);
            let rolled = marks_with(pcm, tail, 2);
            all += whole.len();
            speech += whole.iter().filter(|m| **m == Mark::Speech).count();
            diff += whole.iter().zip(&rolled).filter(|(a, b)| a != b).count();
        }
        println!("{tail:>6}  {diff} of {all} ({:.2}%), speech frames in the reference: {speech}", diff as f64 * 100.0 / all as f64);
    }
}

#[test]
#[ignore = "needs the speech model and clips on this computer"]
fn ear_bench_cost_per_100_ms_chunk() {
    let clips = clips();
    let pcm: Vec<f32> = clips.iter().flat_map(|c| c.1.iter().copied()).collect();
    for (threads, tail) in [(1, TAIL), (2, TAIL), (2, 4_096), (2, 16_384)] {
        let mut ear = Ear::new(0.006, silero::with_threads(threads)).with_tail(tail);
        ear.push(&pcm[..1_600]);
        let (mut worst, mut sum, mut n, mut ran) = (0.0_f64, 0.0_f64, 0, 0);
        for c in pcm.chunks(1_600).filter(|c| c.len() == 1_600) {
            let t = Instant::now();
            ear.push(c);
            let ms = t.elapsed().as_secs_f64() * 1_000.0;
            let quiet = c.chunks(FRAME).map(rms).fold(0.0, f32::max) <= 0.006;
            ran += usize::from(!quiet);
            (sum, n, worst) = (sum + ms, n + 1, worst.max(ms));
        }
        println!("threads {threads} tail {tail:>6}: mean {:.2} ms, worst {worst:.2} ms per 100 ms chunk over {n} chunks ({ran} ran the model)", sum / f64::from(n));
    }
}

#[test]
#[ignore = "needs the speech model and clips on this computer"]
fn ear_bench_noise_and_speech_pieces_before_and_after() {
    println!("\nnoise (30 s each, alone): pieces opened by the detector, plain / behind the gate");
    for kind in ["clicks", "breath", "fan"] {
        for level in [0.01_f32, 0.02, 0.05, 0.1, 0.2] {
            let pcm = noise(kind, 30.0, level);
            let (before, loud_before) = pieces(&pcm, None);
            let marks = marks_with(&pcm, TAIL, 2);
            let (after, loud_after) = pieces(&pcm, Some(&marks));
            println!("{kind:<7} rms {level:<5} pieces {before:>3} -> {after:>3}   loud frames {loud_before:>5} -> {loud_after:>5}");
        }
    }
    println!("\nspeech clips, plain / behind the gate (and mixed with fan noise at rms 0.02)");
    for (name, pcm) in clips() {
        let marks = marks_with(&pcm, TAIL, 2);
        let mixed: Vec<f32> = pcm.iter().zip(noise("fan", pcm.len() as f32 / 16_000.0, 0.02)).map(|(a, b)| a + b).collect();
        let mixed_marks = marks_with(&mixed, TAIL, 2);
        println!("{name:<10} pieces {:?} -> {:?}   with fan {:?} -> {:?}", pieces(&pcm, None), pieces(&pcm, Some(&marks)), pieces(&mixed, None), pieces(&mixed, Some(&mixed_marks)));
    }
}

/// A soft voice in a loud room: of the frames that are speech in the clean clip, the share still loud after 20 s of noise,
/// with the plain detector and behind the gate.
#[test]
#[ignore = "needs the speech model and clips on this computer"]
fn ear_bench_a_voice_in_a_loud_room() {
    println!("\npercent of speech frames heard, after 20 s of the noise");
    for kind in ["fan", "breath", "clicks"] {
        for level in [0.01_f32, 0.03, 0.06] {
            for voice in [0.03_f32, 0.06, 0.12] {
                let (mut all, mut heard) = (0, [0_usize; 2]);
                for (_, clip) in clips() {
                    let gain = voice / rms(&clip);
                    let clean: Vec<f32> = clip.iter().map(|s| s * gain).collect();
                    let marks = marks_with(&clean, TAIL, 1);
                    let lead = 20 * 16_000;
                    let mut mix = noise(kind, 20.0 + clean.len() as f32 / 16_000.0 + 0.1, level);
                    for (m, c) in mix[lead..].iter_mut().zip(&clean) {
                        *m += c;
                    }
                    mix.truncate(lead + clean.len());
                    let gated = marks_with(&mix, TAIL, 1);
                    for (slot, gate) in [false, true].into_iter().enumerate() {
                        let mut v = Vad::new(VadConfig::default());
                        for (i, frame) in mix.as_chunks::<FRAME>().0.iter().enumerate() {
                            let before = v.loud();
                            let _ = if gate { v.push_marked(frame, &gated[i..=i]) } else { v.push(frame) };
                            let k = i.checked_sub(lead / FRAME);
                            heard[slot] += usize::from(v.loud() > before && k.and_then(|k| marks.get(k)) == Some(&Mark::Speech));
                        }
                    }
                    all += marks.iter().filter(|m| **m == Mark::Speech).count();
                }
                let pct = heard.map(|h| h * 100 / all.max(1));
                println!("{kind:<7} {level:<5} voice {voice:<5} plain {:>3}  gate {:>3}", pct[0], pct[1]);
            }
        }
    }
}

/// Kun audible all the time: how many of the clips cut the reply, at 1x the room (`Speech`) and with the ratio kept
/// (`Unjudged` in its place). A clip is Kun's own voice leaking back (no cut wanted) or the person's (a cut wanted).
#[test]
#[ignore = "needs the speech model and clips on this computer"]
fn ear_bench_a_voice_over_kun() {
    use crate::voice::converse::barge::{self, Rule};
    println!("\nclips of all that cut the reply: before the gate / gate 1x / gate with the ratio while Kun plays");
    let clips = clips();
    for (room_kind, room) in [("fan", 0.001_f32), ("fan", 0.004), ("fan", 0.01), ("fan", 0.03), ("breath", 0.01)] {
        for voice in [0.004_f32, 0.008, 0.015, 0.03, 0.06, 0.12] {
            let mut hits = [0_usize; 3];
            for (_, clip) in &clips {
                let gain = voice / rms(clip);
                let lead = 5 * 16_000;
                let mut mix = noise(room_kind, 5.0 + clip.len() as f32 / 16_000.0 + 0.1, room);
                for (m, c) in mix[lead..].iter_mut().zip(clip) {
                    *m += c * gain;
                }
                for (slot, hit) in hits.iter_mut().enumerate() {
                    let mut ear = Ear::new(0.006, silero::with_threads(1));
                    let mut v = Vad::new(VadConfig { early: 0, hangover: 20, ..VadConfig::default() });
                    let (mut barged, mut cut) = (false, false);
                    for (i, c) in mix.chunks(1_600).enumerate() {
                        let mut marks = ear.push(c);
                        if slot == 0 {
                            marks.fill(Mark::Unjudged);
                        }
                        let marks = barge::marks_over_kun(marks, slot == 2 && i * 1_600 >= lead);
                        let outs = v.push_marked(c, &marks);
                        let spoke = v.current().is_some() || outs.iter().any(|o| matches!(o, Out::Piece(_)));
                        let rule = if slot == 0 { Rule::Old } else { Rule::New };
                        cut |= barge::cuts(&mut barged, spoke, i * 1_600 >= lead, v.take_peak(), rule);
                    }
                    *hit += usize::from(cut);
                }
            }
            println!("{room_kind:<7}{room:<6} voice {voice:<6} {:>2} / {:>2} / {:>2}  of {}", hits[0], hits[1], hits[2], clips.len());
        }
    }
}
