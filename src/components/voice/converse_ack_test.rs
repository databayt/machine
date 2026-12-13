use super::*;

fn at(ms: u64) -> (Instant, Instant) {
    let t = Instant::now();
    (t, t + Duration::from_millis(ms))
}

#[test]
fn an_ack_needs_700_ms_and_silence_and_a_turn_not_acked_before_and_no_early_voice() {
    let (t0, t699) = at(699);
    let t700 = t0 + Duration::from_millis(700);
    // closed_at, now, first_audio_ready, last_turn_acked, early_adopted
    assert!(!should_ack(t0, t699, false, false, false), "too soon");
    assert!(should_ack(t0, t700, false, false, false));
    assert!(should_ack(t0, t700 + Duration::from_secs(3), false, false, false));
    assert!(!should_ack(t0, t700, true, false, false), "audio is ready");
    assert!(!should_ack(t0, t700, false, true, false), "the turn before was acked");
    assert!(!should_ack(t0, t700, false, false, true), "an early stream is speaking");
    assert!(!should_ack(t700, t0, false, false, false), "a clock that went back is never 700 ms");
}
