use super::*;
use crate::memory::fixture::{Fx, fact};

#[test]
fn fts5_is_compiled_in() {
    let s = Store::in_memory().unwrap();
    assert_eq!(s.count().unwrap(), 0);
    assert_eq!(s.search("\"anything\"", 5).unwrap().len(), 0);
}

#[test]
fn reindex_reads_me_imports_and_org_and_skips_the_index_file() {
    let mut fx = Fx::new();
    fx.me("mine.md", &fact("mine", "my own fact", "user", "I prefer Arabic."));
    fx.import("theirs.md", &fact("theirs", "from claude code", "feedback", "Use pnpm."));
    fx.import("MEMORY.md", "- [theirs](theirs.md)");
    fx.org("org-fact.md", &fact("org-fact", "the company fact", "project", "24 SAR a student."));
    assert_eq!(fx.reindex(), 3);
    let rows = fx.store.list(None, false).unwrap();
    let scope = |slug: &str| rows.iter().find(|r| r.slug == slug).unwrap().scope.clone();
    assert_eq!((scope("mine"), scope("theirs"), scope("org-fact")), ("me".into(), "me".into(), "org".into()));
    assert!(rows.iter().all(|r| r.source.is_some()));
    assert_eq!(fx.store.list(Some("org"), false).unwrap().len(), 1);
    // idempotent
    assert_eq!(fx.reindex(), 3);
}

#[test]
fn reindex_keeps_uses_and_pins_and_never_touches_a_file() {
    let mut fx = Fx::new();
    let imported = fx.import("theirs.md", &fact("theirs", "from claude code", "feedback", "Use pnpm."));
    let before = std::fs::read_to_string(&imported).unwrap();
    fx.reindex();
    let id = fx.id("theirs");
    fx.store.bump(&[id, id], 1_800_000_000).unwrap();
    fx.store.set_pinned(id, true).unwrap();
    fx.reindex();
    let row = fx.store.row(fx.id("theirs")).unwrap().unwrap();
    assert_eq!((row.uses, row.last_used, row.pinned), (2, Some(1_800_000_000), true));
    assert_eq!(std::fs::read_to_string(&imported).unwrap(), before);
}

#[test]
fn a_closed_file_stays_closed_and_points_at_its_successor() {
    let mut fx = Fx::new();
    fx.me("old.md", "---\nname: Old price\nvalid_to: 1700000000\nsuperseded_by: new\n---\n\n20 SAR.");
    fx.me("new.md", &fact("New price", "24 SAR", "project", "24 SAR."));
    fx.reindex();
    assert_eq!(fx.store.list(None, false).unwrap().len(), 1);
    let all = fx.store.list(None, true).unwrap();
    let old = all.iter().find(|r| r.slug == "old").unwrap();
    assert_eq!((old.valid_to, old.superseded_by), (Some(1_700_000_000), Some(fx.id("new"))));
}

#[test]
fn a_row_can_be_reloaded_deleted_and_found_by_slug_and_hash() {
    let mut fx = Fx::new();
    let p = fx.me("a.md", &fact("Alpha", "first", "user", "one"));
    fx.reindex();
    let row = fx.store.by_slug("me", "a").unwrap().unwrap();
    assert_eq!(fx.store.by_hash(&row.hash).unwrap().unwrap().id, row.id);
    std::fs::write(&p, fact("Alpha", "first", "user", "one two")).unwrap();
    fx.store.reload(row.id).unwrap();
    assert!(fx.store.row(row.id).unwrap().unwrap().body.ends_with("one two"));
    assert_eq!(fx.store.search("\"two\"", 5).unwrap().len(), 1);
    fx.store.delete(row.id).unwrap();
    assert!(fx.store.row(row.id).unwrap().is_none());
    assert_eq!(fx.store.search("\"two\"", 5).unwrap().len(), 0);
}

#[test]
fn episodes_are_kept_and_survive_a_reindex() {
    let mut fx = Fx::new();
    assert_eq!(fx.store.add_episode("s1", "talked about pricing").unwrap(), 1);
    fx.reindex();
    assert_eq!(fx.store.add_episode("s1", "again").unwrap(), 2);
}
