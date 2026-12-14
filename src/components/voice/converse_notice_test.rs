use super::*;

/// `n` dead levels; how many of them said "send".
fn dead(n: &mut Notice, levels: u8) -> usize {
    (0..levels).filter(|_| n.level(0.0)).count()
}

#[test]
fn outside_a_reply_the_notice_goes_straight_out() {
    let mut n = Notice::default();
    assert!(n.raised(false));
    n.playing(true);
    n.playing(false);
    assert_eq!(dead(&mut n, AFTER * 2), 0, "nothing was held");
}

#[test]
fn a_notice_during_a_reply_waits_for_half_a_second_of_dead_input_after_it() {
    let mut n = Notice::default();
    n.playing(true);
    assert!(!n.raised(true));
    assert_eq!(dead(&mut n, AFTER * 2), 0, "levels while the reply plays decide nothing");
    n.playing(false);
    assert_eq!(dead(&mut n, AFTER - 1), 0, "not yet");
    assert!(n.level(0.0), "the microphone stayed dead");
    assert_eq!(dead(&mut n, AFTER * 2), 0, "once");
}

#[test]
fn the_level_at_the_end_of_playback_does_not_decide() {
    // The input was flat while Kun spoke (echo cancelling); the person is heard again right after.
    let mut n = Notice::default();
    n.playing(true);
    n.level(0.0);
    assert!(!n.raised(true));
    n.level(0.0);
    n.playing(false);
    assert_eq!(dead(&mut n, 3), 0);
    assert!(!n.level(0.02), "a live level drops it");
    assert_eq!(dead(&mut n, AFTER * 2), 0, "and it is forgotten");
}

#[test]
fn the_threshold_is_the_detectors_dead_level() {
    for (rms, sent) in [(DEAD * 0.5, true), (DEAD, false), (0.3, false)] {
        let mut n = Notice::default();
        n.raised(true);
        n.playing(false);
        let said = (0..AFTER).filter(|_| n.level(rms)).count();
        assert_eq!(said == 1, sent, "{rms}");
    }
}

#[test]
fn a_new_reply_puts_a_waiting_notice_back_on_hold() {
    let mut n = Notice::default();
    n.raised(true);
    n.playing(false);
    assert_eq!(dead(&mut n, AFTER - 1), 0);
    n.playing(true); // the next sentence of the reply starts
    assert_eq!(dead(&mut n, AFTER * 2), 0, "held again while it plays");
    n.playing(false);
    assert_eq!(dead(&mut n, AFTER), 1, "counted afresh after it");
}

#[test]
fn a_notice_raised_after_playback_goes_out_once() {
    let mut n = Notice::default();
    n.raised(true);
    n.playing(false);
    assert_eq!(dead(&mut n, 2), 0);
    assert!(n.raised(false), "the listener's own notice goes out now");
    assert_eq!(dead(&mut n, AFTER * 2), 0, "and the held one is not sent after it");
}
