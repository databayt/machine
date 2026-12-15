#![allow(clippy::cast_precision_loss)]
use super::*;

fn quiet(n: usize) -> Vec<f32> {
    (0..n).map(|i| 0.001 * ((i % 7) as f32 - 3.0) / 3.0).collect()
}

fn loud(n: usize) -> Vec<f32> {
    (0..n).map(|i| 0.3 * (i as f32 * 0.2).sin()).collect()
}

#[test]
fn a_piece_shorter_than_the_window_gives_nothing() {
    assert!(loudest(&loud(47_999), 48_000).is_none());
}

#[test]
fn a_piece_of_exactly_the_window_is_taken_whole() {
    let p = loud(48_000);
    assert_eq!(loudest(&p, 48_000).unwrap().len(), 48_000);
}

#[test]
fn the_window_lands_on_the_speech() {
    let p = [quiet(32_000), loud(48_000), quiet(32_000)].concat();
    let w = loudest(&p, 48_000).unwrap();
    assert_eq!(w.len(), 48_000);
    assert!(w.iter().any(|s| s.abs() > 0.25));
    let quiet_in = w.iter().filter(|s| s.abs() < 0.01).count();
    assert!(quiet_in < 2_000, "{quiet_in} quiet samples came with it");
}

#[test]
fn an_odd_length_never_reads_past_the_end() {
    let p = loud(48_000 + 399);
    assert_eq!(loudest(&p, 48_000).unwrap().len(), 48_000);
}
