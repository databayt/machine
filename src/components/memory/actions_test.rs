use super::*;
use crate::memory::{
    fixture::{Fx, cand, fact},
    write::write,
};

#[test]
fn a_fact_of_this_computer_is_forgotten_with_its_file() {
    let fx = Fx::new();
    let Decision::Add { id } = write(&fx.store, &fx.src.me, &cand("tip", "A tip", "Be kind."), 1).unwrap() else { panic!() };
    let file = fx.src.me.join("tip.md");
    assert!(file.exists());
    forget_in(&fx.store, &fx.src.me, id).unwrap();
    assert!(!file.exists() && fx.store.row(id).unwrap().is_none());
    assert!(forget_in(&fx.store, &fx.src.me, id).unwrap_err().to_string().contains("not there"));
}

#[test]
fn org_team_and_imported_facts_cannot_be_forgotten() {
    let mut fx = Fx::new();
    let org = fx.org("o.md", &fact("Org fact", "x.", "project", "Body."));
    let imported = fx.import("i.md", &fact("Imported", "x.", "feedback", "Body."));
    fx.reindex();
    for slug in ["o", "i"] {
        let e = forget_in(&fx.store, &fx.src.me, fx.id(slug)).unwrap_err().to_string();
        assert!(e.contains("only a memory written on this computer"), "{e}");
    }
    assert!(org.exists() && imported.exists());
    assert_eq!(fx.store.count().unwrap(), 2);
}

#[test]
fn a_pin_on_a_file_of_this_computer_lives_in_the_file() {
    let mut fx = Fx::new();
    let Decision::Add { id } = write(&fx.store, &fx.src.me, &cand("tip", "A tip", "Be kind."), 1).unwrap() else { panic!() };
    pin_in(&fx.store, &fx.src.me, id, true).unwrap();
    assert!(std::fs::read_to_string(fx.src.me.join("tip.md")).unwrap().contains("pinned: true\n"));
    fx.reindex();
    assert!(fx.store.row(fx.id("tip")).unwrap().unwrap().pinned);
    pin_in(&fx.store, &fx.src.me, fx.id("tip"), false).unwrap();
    fx.reindex();
    assert!(!fx.store.row(fx.id("tip")).unwrap().unwrap().pinned);
}

#[test]
fn a_pin_on_a_read_only_file_lives_in_the_index_and_leaves_the_file_alone() {
    let mut fx = Fx::new();
    let p = fx.org("o.md", &fact("Org fact", "x.", "project", "Body."));
    let before = std::fs::read_to_string(&p).unwrap();
    fx.reindex();
    pin_in(&fx.store, &fx.src.me, fx.id("o"), true).unwrap();
    fx.reindex();
    assert!(fx.store.row(fx.id("o")).unwrap().unwrap().pinned);
    assert_eq!(std::fs::read_to_string(&p).unwrap(), before);
}

#[test]
fn only_the_three_scopes_pass() {
    assert!(scope_ok("me") && scope_ok("team") && scope_ok("org"));
    assert!(!scope_ok("") && !scope_ok("all") && !scope_ok("../me"));
}
