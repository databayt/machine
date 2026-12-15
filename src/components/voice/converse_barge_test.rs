use super::*;

#[test]
fn the_old_rule_cuts_at_once_and_the_new_one_waits_for_a_run() {
    for (rule, run, cut) in [(Rule::Old, 0, true), (Rule::New, CUT_FRAMES - 1, false), (Rule::New, CUT_FRAMES, true)] {
        let mut barged = false;
        assert_eq!(cuts(&mut barged, true, true, run, rule), cut, "{rule:?} {run}");
    }
}

#[test]
fn nothing_is_cut_while_nothing_plays_and_a_cut_stands_until_the_speech_is_over() {
    let mut barged = false;
    assert!(!cuts(&mut barged, true, false, 99, Rule::New));
    assert!(cuts(&mut barged, true, true, 99, Rule::New));
    assert!(!cuts(&mut barged, true, true, 99, Rule::New), "once");
    assert!(!cuts(&mut barged, false, true, 0, Rule::New));
    assert!(cuts(&mut barged, true, true, 99, Rule::New), "the next speech cuts again");
}

#[test]
fn over_kun_speech_keeps_the_ratio_and_noise_stays_noise() {
    use crate::voice::session::vad::Mark;
    let marks = vec![Mark::Speech, Mark::Noise, Mark::Unjudged];
    assert_eq!(marks_over_kun(marks.clone(), false), marks);
    assert_eq!(marks_over_kun(marks, true), [Mark::Unjudged, Mark::Noise, Mark::Unjudged]);
}
