use super::{Earlier, Phase};

#[test]
fn the_planner_is_told_what_the_person_asked_before() {
    let e = Earlier::default();
    assert_eq!(e.with("open Notes"), "open Notes");
    e.ended("open Notes and\nwrite milk", Phase::Done);
    let t = e.with("now make it bold");
    assert!(t.starts_with("now make it bold\n") && t.contains("open Notes and write milk") && t.contains("it was done"), "{t}");
    e.ended("send it", Phase::Declined);
    assert!(e.with("x").contains("said no") && !e.with("x").contains("milk"));
}

#[test]
fn a_long_request_is_cut() {
    let e = Earlier::default();
    e.ended(&"\u{633}".repeat(4_000), Phase::Done);
    assert!(e.with("x").chars().count() < 700);
}
