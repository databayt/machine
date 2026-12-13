use super::*;

#[test]
fn a_connective_or_a_filler_at_the_end_trails_off() {
    for t in ["I want to check, um", "I want to check and", "well but", "Because", "so...", "It is, like,", "Um.", "this or"] {
        assert!(trails_off(t), "{t}");
    }
    for t in ["شغل الدفع و", "أنا بدي أشوف، بس", "هذا يعني...", "عشان", "لأنو", "لكن،"] {
        assert!(trails_off(t), "{t}");
    }
}

#[test]
fn a_finished_thought_does_not() {
    for t in ["I want to check the sprint.", "I want to check the band", "Android", "so I did it", "", "   ", "what do you like?", "ما رأيك في هذا؟", "قلت لك والله", "أنا أحب الورد"] {
        assert!(!trails_off(t), "{t}");
    }
}

#[test]
fn case_and_punctuation_do_not_matter() {
    assert!(trails_off("I want to check, UM..."));
    assert!(trails_off("  and,  "));
    assert!(trails_off("and…"));
    assert!(!trails_off("The band."));
}

#[test]
fn the_link_hands_a_request_over_once() {
    let link = HoldLink::default();
    assert_eq!(link.take(), 0);
    link.ask(HOLD_FRAMES);
    assert_eq!((link.take(), link.take()), (HOLD_FRAMES, 0));
    link.set_merged(3);
    assert_eq!(link.merged(), 3);
}
