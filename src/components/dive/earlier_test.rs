use super::{Earlier, Phase};

#[test]
fn the_planner_is_told_what_came_before() {
    let e = Earlier::default();
    assert_eq!(e.with("open Notes"), "open Notes");
    e.ended("open Notes and write milk", Phase::Done, "Wrote\nmilk.");
    let t = e.with("now make it bold");
    assert!(t.starts_with("now make it bold\n"), "{t}");
    assert!(t.contains("open Notes and write milk") && t.contains("done. Wrote milk."), "{t}");
    e.ended("send it", Phase::Declined, "secret reason");
    assert!(e.with("x").contains("said no") && !e.with("x").contains("milk"));
}

#[test]
fn a_long_end_is_cut() {
    let e = Earlier::default();
    e.ended("t", Phase::Done, &"س".repeat(5_000));
    assert!(e.with("x").chars().count() < 700);
}
