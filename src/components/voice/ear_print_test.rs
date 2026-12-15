#![allow(clippy::cast_precision_loss, clippy::cast_possible_truncation, clippy::print_stdout)]
use std::{collections::BTreeMap, f64::consts::TAU, time::Instant};

use super::*;

/// What torchaudio and ONNX Runtime make of `sound()`.
#[derive(serde::Deserialize)]
struct Golden {
    frames: usize,
    mel: BTreeMap<usize, Vec<f32>>,
    emb: Vec<f32>,
}

fn golden() -> Golden {
    serde_json::from_str(include_str!("ear_print.fixture.json")).unwrap()
}

/// Three seconds of moving tones, on the 16-bit grid of a recording.
fn sound() -> Vec<f32> {
    (0..SAMPLES)
        .map(|i| {
            let t = i as f64 / 16_000.0;
            let low = 0.3 * (TAU * 150.0 * t).sin() * (1.0 + 0.5 * (TAU * 3.0 * t).sin());
            let mid = 0.15 * (TAU * 900.0 * t + 3.0 * (TAU * 4.0 * t).sin()).sin();
            ((low + mid + 0.05 * (TAU * 2_700.0 * t).sin()) * 32_767.0).round() as f32 / 32_768.0
        })
        .collect()
}

#[test]
fn the_features_are_the_ones_the_model_was_trained_on() {
    let (got, want) = (Fbank::default().compute(&sound()), golden());
    assert_eq!(got.len(), want.frames * MELS);
    for (row, mel) in want.mel {
        let off = got[row * MELS..].iter().zip(&mel).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
        assert!(off < 0.02, "frame {row} is off by {off}");
    }
}

#[test]
fn too_little_sound_has_no_frames() {
    assert_eq!((frames(399), frames(400), frames(SAMPLES)), (0, 1, 298));
    assert!(Fbank::default().compute(&[0.0; 100]).is_empty());
}

/// Run by `windows.yml` with the model in `KUN_MODELS_DIR`, and by hand: `cargo test --lib speaker_model -- --ignored --nocapture`.
#[test]
#[ignore = "needs the 26 MB speaker model in KUN_MODELS_DIR"]
fn speaker_model_gives_the_reference_print_and_says_how_long_it_took() {
    let start = Instant::now();
    let printer = Printer::load(&path()).unwrap();
    let load = start.elapsed().as_millis();
    let got = printer.print(&sound()).unwrap();
    assert!(got.like(&Print(golden().emb)) > 0.9999, "{}", got.like(&Print(golden().emb)));
    assert!(printer.print(&sound()[1..]).is_none(), "too short for a print");
    let mut ms: Vec<u128> = (0..10)
        .map(|_| {
            let start = Instant::now();
            assert!(printer.print(&sound()).is_some());
            start.elapsed().as_millis()
        })
        .collect();
    ms.sort_unstable();
    println!("SPEAKER MODEL load {load} ms, one 3 s print {} ms median, {} ms worst", ms[5], ms[9]);
}
