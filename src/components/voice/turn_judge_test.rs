#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::print_stdout)]
use std::{collections::BTreeMap, f64::consts::TAU, time::Instant};

use super::*;

/// What `WhisperFeatureExtractor` and ONNX Runtime make of `sound(n)`.
#[derive(serde::Deserialize)]
struct Golden {
    mel: BTreeMap<usize, Vec<f32>>,
    done: f32,
}

fn golden() -> BTreeMap<String, Golden> {
    serde_json::from_str(include_str!("turn_judge.fixture.json")).unwrap()
}

/// Moving tones, on the 16-bit grid of a recording: 3 s (padded to the model's 8) and 10 s (cut to it).
fn sound(name: &str) -> Vec<f32> {
    let n = if name == "short" { 48_000 } else { 160_000 };
    (0..n)
        .map(|i| {
            let t = f64::from(i) / 16_000.0;
            let low = 0.3 * (TAU * 150.0 * t).sin() * (1.0 + 0.5 * (TAU * 3.0 * t).sin());
            let mid = 0.15 * (TAU * 900.0 * t + 3.0 * (TAU * 4.0 * t).sin()).sin();
            ((low + mid + 0.05 * (TAU * 2_700.0 * t).sin()) * 32_767.0).round() as f32 / 32_768.0
        })
        .collect()
}

#[test]
fn the_features_are_the_ones_the_model_was_trained_on() {
    for (name, want) in golden() {
        let got = Mel::default().compute(&sound(&name));
        assert_eq!(got.len(), MELS * FRAMES);
        for (frame, mel) in want.mel {
            let off = mel.iter().enumerate().map(|(b, v)| (got[b * FRAMES + frame] - v).abs()).fold(0.0, f32::max);
            assert!(off < 0.01, "{name}: frame {frame} is off by {off}");
        }
    }
}

#[test]
fn silence_and_no_sound_at_all_have_features() {
    for pcm in [vec![], vec![0.0; 1_000]] {
        assert!(Mel::default().compute(&pcm).iter().all(|v| v.is_finite()));
    }
}

/// Run by `windows.yml` with the model in `KUN_MODELS_DIR`, and by hand: `cargo test --lib turn_model -- --ignored --nocapture`.
#[test]
#[ignore = "needs the 32 MB turn model in KUN_MODELS_DIR"]
fn turn_model_gives_the_reference_answers_and_says_how_long_it_took() {
    let start = Instant::now();
    let model = SmartTurn::load(&path()).unwrap();
    let load = start.elapsed().as_millis();
    for (name, want) in golden() {
        let got = model.finished(&sound(&name)).unwrap();
        assert!((got - want.done).abs() < 0.01, "{name}: {got} against {}", want.done);
    }
    let mut ms: Vec<u128> = (0..10)
        .map(|_| {
            let start = Instant::now();
            assert!(model.finished(&sound("long")).is_some());
            start.elapsed().as_millis()
        })
        .collect();
    ms.sort_unstable();
    println!("TURN MODEL load {load} ms, one piece {} ms median, {} ms worst", ms[5], ms[9]);
}
