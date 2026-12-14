use super::*;

#[test]
fn outside_a_reply_the_notice_goes_straight_out() {
    let mut n = Notice::default();
    assert!(n.raised(false));
    assert!(!n.played(), "nothing was held");
}

#[test]
fn a_notice_during_a_reply_is_held_and_sent_when_the_mic_is_still_dead() {
    let mut n = Notice::default();
    n.level(0.0);
    assert!(!n.raised(true));
    assert!(n.played());
    assert!(!n.played(), "once");
}

#[test]
fn a_held_notice_is_dropped_when_the_mic_came_back() {
    let mut n = Notice::default();
    n.level(0.0);
    assert!(!n.raised(true));
    n.level(0.02);
    assert!(!n.played());
    assert!(!n.played(), "and forgotten");
}

#[test]
fn the_threshold_is_the_detectors_dead_level() {
    let mut n = Notice::default();
    for (rms, sent) in [(DEAD * 0.5, true), (DEAD, false), (0.3, false)] {
        n.level(rms);
        n.raised(true);
        assert_eq!(n.played(), sent, "{rms}");
    }
}

#[test]
fn with_no_level_seen_the_notice_itself_is_the_evidence() {
    let mut n = Notice::default();
    n.raised(true);
    assert!(n.played());
}
