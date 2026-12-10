use std::fs;

use super::*;
use crate::memory::{
    files::now,
    fixture::{Fx, age, fact},
};

fn low(name: &str, importance: u8) -> String {
    format!("---\nname: {name}\ndescription: a small thing\nmetadata:\n  type: project\nimportance: {importance}\n---\n\nsmall thing {name}\n")
}

fn run(fx: &mut Fx, dry: bool) -> SleepReport {
    sleep(&mut fx.store, &fx.src, &fx.root, now(), dry).unwrap()
}

#[test]
fn the_shorter_of_two_same_titled_facts_is_folded_into_the_longer() {
    let mut fx = Fx::new();
    fx.me("a.md", &fact("Pilot price for schools", "24 SAR", "project", "24 SAR a student, billed in four parts over the year."));
    fx.me("b.md", &fact("Pilot price for schools now", "26 SAR", "project", "26 SAR."));
    fx.me("c.md", &fact("Voice", "stock", "feedback", "Stock voice."));
    let report = run(&mut fx, false);
    assert!(report.actions.contains(&Action::Merge { from: "b".into(), into: "a".into() }), "{:?}", report.actions);
    let winner = fs::read_to_string(fx.src.me.join("a.md")).unwrap();
    assert!(winner.contains("## Update") && winner.contains("26 SAR."), "{winner}");
    let loser = fs::read_to_string(fx.src.me.join("b.md")).unwrap();
    assert!(loser.contains("valid_to:") && loser.contains("superseded_by: a"), "{loser}");
    let open: Vec<String> = fx.store.list(Some("me"), false).unwrap().into_iter().map(|r| r.slug).collect();
    assert_eq!(open.len(), 2, "{open:?}");
    assert!(!open.contains(&"b".to_owned()));
    // a second pass finds nothing left to do, and the index is the same
    let again = run(&mut fx, false);
    assert!(again.actions.is_empty(), "{:?}", again.actions);
}

fn pinned(text: &str) -> String {
    text.replacen("\n---\n\n", "\npinned: true\n---\n\n", 1)
}

#[test]
fn a_pin_survives_a_merge() {
    let mut fx = Fx::new();
    fx.me("a.md", &fact("Pilot price for schools", "x", "project", "A long fact about the pilot price, long enough to win."));
    fx.me("b.md", &pinned(&fact("Pilot price for schools now", "y", "project", "short")));
    run(&mut fx, false);
    let a = fx.store.list(Some("me"), false).unwrap().into_iter().find(|r| r.slug == "a").unwrap();
    assert!(a.pinned);
    assert!(fs::read_to_string(fx.src.me.join("a.md")).unwrap().contains("pinned: true"));
}

#[test]
fn only_a_stale_low_unused_unpinned_fact_expires_and_its_file_stays() {
    let mut fx = Fx::new();
    let old = fx.me("old.md", &low("old", 2));
    let kept_high = fx.me("high.md", &low("high", 3));
    let kept_pin = fx.me("pin.md", &pinned(&low("pin", 1)));
    fx.me("fresh.md", &low("fresh", 1));
    for p in [&old, &kept_high, &kept_pin] {
        age(p, 200);
    }
    let report = run(&mut fx, false);
    let expired: Vec<_> = report.actions.iter().filter(|a| matches!(a, Action::Expire { .. })).collect();
    assert_eq!(expired, [&Action::Expire { slug: "old".into() }]);
    assert!(old.exists() && fs::read_to_string(&old).unwrap().contains("valid_to:"));
    let open: Vec<String> = fx.store.list(Some("me"), false).unwrap().into_iter().map(|r| r.slug).collect();
    assert!(!open.contains(&"old".to_owned()) && open.len() == 3, "{open:?}");
}

#[test]
fn a_used_fact_does_not_expire() {
    let mut fx = Fx::new();
    let p = fx.me("used.md", &low("used", 1));
    age(&p, 300);
    fx.reindex();
    let id = fx.id("used");
    fx.store.bump(&[id], now()).unwrap();
    assert!(run(&mut fx, false).actions.iter().all(|a| !matches!(a, Action::Expire { .. })));
}

#[test]
fn a_dry_run_changes_nothing_but_says_what_it_would_do() {
    let mut fx = Fx::new();
    fx.me("a.md", &fact("Pilot price for schools", "x", "project", "A long enough fact to win the merge."));
    fx.me("b.md", &fact("Pilot price for schools now", "y", "project", "short"));
    let p = fx.me("old.md", &low("old", 1));
    age(&p, 400);
    let before = (fs::read_to_string(fx.src.me.join("a.md")).unwrap(), fs::read_to_string(fx.src.me.join("b.md")).unwrap(), fs::read_to_string(&p).unwrap());
    let report = run(&mut fx, true);
    assert!(report.dry_run);
    assert!(report.actions.contains(&Action::Merge { from: "b".into(), into: "a".into() }));
    assert!(report.actions.contains(&Action::Expire { slug: "old".into() }));
    assert_eq!(before, (fs::read_to_string(fx.src.me.join("a.md")).unwrap(), fs::read_to_string(fx.src.me.join("b.md")).unwrap(), fs::read_to_string(&p).unwrap()));
    assert!(!fx.src.me.join("MEMORY.md").exists() && !fx.root.join("sleep.log").exists());
}

#[test]
fn the_index_file_has_one_line_per_live_fact_and_the_log_one_json_line_per_action() {
    let mut fx = Fx::new();
    fx.me("a.md", &fact("Pilot [price]", "24 SAR a student", "project", "**24 SAR a student.**"));
    fx.me("v.md", &fact("Voice", "stock voice", "feedback", "Stock voice."));
    run(&mut fx, false);
    let index = fs::read_to_string(fx.src.me.join("MEMORY.md")).unwrap();
    let lines: Vec<&str> = index.lines().collect();
    assert_eq!(lines.len(), 2, "{index}");
    assert!(lines.contains(&"- [Pilot price](a.md) — 24 SAR a student"), "{index}");
    assert!(lines.contains(&"- [Voice](v.md) — stock voice"), "{index}");
    let log = fs::read_to_string(fx.root.join("sleep.log")).unwrap();
    let first: serde_json::Value = serde_json::from_str(log.lines().next().unwrap()).unwrap();
    assert_eq!(first["action"], "index");
    assert!(first["ts"].is_number());
    // the index file is not a fact
    fx.reindex();
    assert_eq!(fx.store.list(Some("me"), false).unwrap().len(), 2);
}

#[test]
fn imported_and_org_facts_are_never_merged_or_expired() {
    let mut fx = Fx::new();
    fx.me("a.md", &fact("Pilot price for schools", "x", "project", "Mine."));
    let imp = fx.import("a-copy.md", &low("Pilot price for schools", 1));
    let org = fx.org("o.md", &low("Org small", 1));
    age(&imp, 400);
    age(&org, 400);
    let report = run(&mut fx, false);
    assert!(report.actions.iter().all(|a| matches!(a, Action::Index { .. })), "{:?}", report.actions);
    assert!(!fs::read_to_string(&imp).unwrap().contains("valid_to"));
}
