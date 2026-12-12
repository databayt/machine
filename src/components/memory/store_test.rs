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

#[test]
fn single_files_and_the_drop_folder_are_read_only_imports_split_by_section() {
    let mut fx = Fx::new();
    let dir = fx._tmp.path().join("codex");
    std::fs::create_dir_all(&dir).unwrap();
    let agents = dir.join("AGENTS.md");
    std::fs::write(&agents, "# Agents\nIntro line.\n\n## Style\nUse pnpm.\n```\n## not a heading\n```\n\n## Empty\n\n## Ports\nAlways 3000.\n").unwrap();
    let drop = fx._tmp.path().join("memory/import");
    std::fs::create_dir_all(&drop).unwrap();
    std::fs::write(drop.join("export.md"), "Just one paragraph about the user.").unwrap();
    std::fs::write(drop.join("framed.md"), &fact("framed", "has frontmatter", "user", "Prefers Arabic.")).unwrap();
    fx.src.import_files = vec![agents.clone(), dir.join("missing.md")];
    fx.src.drop = Some(drop);
    assert_eq!(fx.reindex(), 5);
    let rows = fx.store.list(Some("me"), false).unwrap();
    let from = |needle: &str| rows.iter().filter(|r| r.source.as_deref().is_some_and(|s| s.contains(needle))).collect::<Vec<_>>();
    let codex = from("AGENTS.md");
    let mut titles = codex.iter().map(|r| r.title.as_str()).collect::<Vec<_>>();
    titles.sort_unstable();
    assert_eq!(titles, ["Agents", "Ports", "Style"]);
    assert!(codex.iter().find(|r| r.title == "Style").unwrap().body.contains("## not a heading"), "a fence does not split");
    assert!(codex.iter().all(|r| r.scope == "me"));
    assert_eq!(from("export.md").len(), 1);
    assert_eq!(from("framed.md")[0].title, "framed");
    let slugs: std::collections::HashSet<_> = rows.iter().map(|r| r.slug.clone()).collect();
    assert_eq!(slugs.len(), rows.len(), "slugs are unique");
    assert_eq!(std::fs::read_to_string(&agents).unwrap().lines().next(), Some("# Agents"));
    assert_eq!(fx.reindex(), 5, "idempotent");
}

#[test]
#[allow(unsafe_code)]
fn standard_sources_find_codex_and_gemini_files_and_make_the_drop_folder() {
    let tmp = tempfile::tempdir().unwrap();
    let (codex, gemini) = (tmp.path().join("codex"), tmp.path().join("gemini"));
    std::fs::create_dir_all(&codex).unwrap();
    std::fs::create_dir_all(&gemini).unwrap();
    std::fs::write(codex.join("AGENTS.md"), "x").unwrap();
    // SAFETY: only this test touches these two variables.
    unsafe {
        std::env::set_var("CODEX_DIR", &codex);
        std::env::set_var("GEMINI_DIR", &gemini);
    }
    let root = tmp.path().join("memory");
    let src = crate::memory::sources::Sources::standard(&root);
    unsafe {
        std::env::remove_var("CODEX_DIR");
        std::env::remove_var("GEMINI_DIR");
    }
    assert_eq!(src.import_files, vec![codex.join("AGENTS.md")], "GEMINI.md is absent, so it is not listed");
    assert!(root.join("import").is_dir());
    assert_eq!(src.drop.as_deref(), Some(root.join("import").as_path()));
}
