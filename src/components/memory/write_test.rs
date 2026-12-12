use std::fs;

use super::*;
use crate::memory::{
    files::now,
    fixture::{Fx, cand, fact},
    recall::recall,
};

const T: i64 = 1_797_000_000; // 2026-12-11

fn write_ok(fx: &Fx, c: &Candidate) -> Decision {
    write(&fx.store, &fx.src.me, c, T).unwrap()
}

#[test]
fn a_new_fact_is_added_as_a_file_and_a_row() {
    let fx = Fx::new();
    let mut c = cand("pilot-price", "Pilot price", "**24 SAR a student.**");
    c.why = Some("founding offer".into());
    let Decision::Add { id } = write_ok(&fx, &c) else { panic!("not an add") };
    let row = fx.store.row(id).unwrap().unwrap();
    assert_eq!((row.scope.as_str(), row.slug.as_str(), row.kind.as_str()), ("me", "pilot-price", "project"));
    assert_eq!(row.why.as_deref(), Some("founding offer"));
    let file = fx.src.me.join("pilot-price.md");
    assert_eq!(row.source.as_deref(), Some(file.display().to_string().as_str()));
    assert!(fs::read_to_string(file).unwrap().starts_with("---\nname: Pilot price\n"));
    assert_eq!(recall(&fx.store, "pilot price", &[], None, 3, now()).unwrap().len(), 1);
}

#[test]
fn the_same_fact_twice_is_a_noop_even_respelled() {
    let fx = Fx::new();
    let Decision::Add { id } = write_ok(&fx, &cand("school", "المدرسة", "تعمل بتطبيقها")) else { panic!() };
    assert_eq!(write_ok(&fx, &cand("school-again", "المدرسه", "  تعمل  بتطبيقها ")), Decision::Noop { id });
    assert_eq!(fx.store.list(None, false).unwrap().len(), 1);
}

#[test]
fn the_same_slug_with_new_words_appends_an_update_section() {
    let fx = Fx::new();
    let Decision::Add { id } = write_ok(&fx, &cand("pilot-price", "Pilot price", "24 SAR a student.")) else { panic!() };
    let mut c = cand("pilot-price", "Pilot price", "Now 26 SAR a student.");
    c.how = Some("quote 26".into());
    assert_eq!(write_ok(&fx, &c), Decision::Update { id });
    let text = fs::read_to_string(fx.src.me.join("pilot-price.md")).unwrap();
    assert!(text.contains("24 SAR a student.") && text.contains("## Update 2026-12-11\n\nNow 26 SAR a student."), "{text}");
    let row = fx.store.row(id).unwrap().unwrap();
    assert!(row.body.contains("Now 26 SAR") && row.how.as_deref() == Some("quote 26"));
    assert_eq!(fx.store.list(None, false).unwrap().len(), 1);
}

#[test]
fn a_title_that_says_the_same_is_the_same_fact() {
    let fx = Fx::new();
    let Decision::Add { id } = write_ok(&fx, &cand("pilot-price", "Pilot price for schools", "24 SAR.")) else { panic!() };
    assert_eq!(write_ok(&fx, &cand("pilot-pricing", "Pilot price for schools!", "26 SAR.")), Decision::Update { id });
    // a different title is a different fact
    assert!(matches!(write_ok(&fx, &cand("voice", "Pilot voice", "stock")), Decision::Add { .. }));
}

#[test]
fn a_superseding_fact_closes_the_old_one_and_takes_its_name() {
    let mut fx = Fx::new();
    let Decision::Add { id: old } = write_ok(&fx, &cand("pilot-price", "Pilot price", "24 SAR.")) else { panic!() };
    let mut c = cand("pilot-price", "Pilot price", "26 SAR.");
    c.supersede = true;
    let Decision::Supersede { id, old: closed } = write_ok(&fx, &c) else { panic!() };
    assert_eq!(closed, old);
    let old_row = fx.store.row(old).unwrap().unwrap();
    assert_eq!((old_row.valid_to, old_row.superseded_by), (Some(T), Some(id)));
    let hits = recall(&fx.store, "pilot price", &[], None, 5, now()).unwrap();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].row.id, id);
    assert!(hits[0].row.body.contains("26 SAR"));
    // the files carry it: a rebuild from them gives the same answer
    assert!(fx.src.me.join("pilot-price.md").exists() && fx.src.me.join("pilot-price.2026-12-11.md").exists());
    fx.store.reindex(&fx.src).unwrap();
    let open = fx.store.list(None, false).unwrap();
    assert_eq!(open.len(), 1);
    assert!(open[0].body.contains("26 SAR"));
    assert_eq!(fx.store.list(None, true).unwrap().len(), 2);
}

#[test]
fn a_supersede_under_another_slug_closes_the_old_file_in_place() {
    let fx = Fx::new();
    write_ok(&fx, &cand("pilot-price", "Pilot price", "24 SAR."));
    let mut c = cand("pilot-price-v2", "Pilot price", "26 SAR.");
    c.supersede = true;
    assert!(matches!(write_ok(&fx, &c), Decision::Supersede { .. }));
    let old = fs::read_to_string(fx.src.me.join("pilot-price.md")).unwrap();
    assert!(old.contains(&format!("valid_to: {T}")) && old.contains("superseded_by: pilot-price-v2"), "{old}");
}

#[test]
fn imported_and_org_files_are_never_rewritten() {
    let mut fx = Fx::new();
    let imported = fx.import("pilot-price.md", &fact("Pilot price", "24 SAR", "project", "24 SAR a student."));
    let org = fx.org("pilot-pricing.md", &fact("Pilot price org", "24 SAR", "project", "Org says 24."));
    fx.reindex();
    let (a, b) = (fs::read_to_string(&imported).unwrap(), fs::read_to_string(&org).unwrap());
    // the same slug as the import: a new file of this computer, not an update of the import
    let Decision::Add { id } = write_ok(&fx, &cand("pilot-price", "Pilot price", "26 SAR a student.")) else { panic!() };
    assert!(fx.src.me.join("pilot-price.md").exists());
    let mut c = cand("pilot-price", "Pilot price", "27 SAR.");
    c.supersede = true;
    assert!(matches!(write_ok(&fx, &c), Decision::Supersede { old, .. } if old == id));
    assert_eq!((fs::read_to_string(&imported).unwrap(), fs::read_to_string(&org).unwrap()), (a, b));
}

#[test]
fn a_fact_the_company_already_holds_is_a_noop() {
    let mut fx = Fx::new();
    fx.org("pilot-pricing.md", &fact("Pilot price org", "24 SAR", "project", "Org says 24."));
    fx.reindex();
    let org_id = fx.id("pilot-pricing");
    // the body is the description line plus the text, as the index holds it
    let same = cand("mine", "Pilot price org", "24 SAR\n\nOrg says 24.");
    assert_eq!(write_ok(&fx, &same), Decision::Noop { id: org_id });
    assert!(fs::read_dir(&fx.src.me).unwrap().next().is_none());
}

#[test]
fn every_limit_of_the_proposal_path_applies() {
    let fx = Fx::new();
    let err = |c: Candidate| write(&fx.store, &fx.src.me, &c, T).unwrap_err().to_string();
    assert!(err(cand("a", "", "b")).contains("title"));
    assert!(err(cand("a", &"t".repeat(121), "b")).contains("title"));
    assert!(err(cand("Bad Slug", "t", "b")).contains("slug"));
    assert!(err(cand("a", "t", "")).contains("8192"));
    assert!(err(cand("a", "t", &"b".repeat(8193))).contains("8192"));
    assert!(err(Candidate { kind: "secret".into(), ..cand("a", "t", "b") }).contains("type"));
    assert!(err(Candidate { dept: Some("../x".into()), ..cand("a", "t", "b") }).contains("department"));
    assert!(err(Candidate { importance: Some(9), ..cand("a", "t", "b") }).contains("importance"));
    assert!(fs::read_dir(&fx.src.me).unwrap().next().is_none(), "a refused fact leaves no file");
}

#[test]
fn secrets_are_refused_in_any_field() {
    let fx = Fx::new();
    let bad = [
        "the key is sk-ant-api03-abcdefghijklmnop1234",
        "token ghp_abcdefghijklmnopqrstuvwx",
        "-----BEGIN OPENSSH PRIVATE KEY-----",
        "PIN: 260137",
        "password = hunter2hunter",
        "postgres://user:pw@host/db",
        "eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2QT4fw",
        "gho_abcdefghijklmnopqrstuvwxyz0123",
        "github_pat_11ABCDEFG0abcdefghijklmnop",
        "xoxb-1234567890-abcdefghij",
        "AKIAIOSFODNN7EXAMPLE",
        "secret: abcdefghijklmnopqrstuvwxyzabcdefghij",
        "api_key = deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
    ];
    for s in bad {
        for c in [cand("a", "t", s), Candidate { why: Some(s.into()), ..cand("a", "t", "ok") }, cand("a", s, "ok")] {
            let e = write(&fx.store, &fx.src.me, &c, T).unwrap_err().to_string();
            assert!(e.contains("not stored"), "{s}: {e}");
        }
    }
    for fine in ["pinned the post", "mapping: the first step", "tokens are counted per day", "ship it at 21:00 school time"] {
        assert!(secret_reason(fine).is_none(), "{fine}");
    }
}
