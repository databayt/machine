//! The team scope: facts in the shared notes folder's `memory/`.

use std::{collections::BTreeMap, fs, path::Path};

use serde_json::{Value, json};

use super::{
    actions::{forget_any, retire_in, write_scoped},
    mcp::Memory,
    mcp_team::spot,
    recall::recall,
    sleep::sleep,
    types::Decision,
};
use crate::memory::fixture::{Fx, age, cand, fact};

const T: i64 = 1_797_000_000; // 2026-12-11

fn tree(dir: &Path) -> BTreeMap<String, Vec<u8>> {
    fs::read_dir(dir).unwrap().filter_map(Result::ok).map(|e| (e.file_name().to_string_lossy().into_owned(), fs::read(e.path()).unwrap())).collect()
}

fn team_dir(fx: &Fx) -> &Path {
    fx.src.team.as_deref().unwrap()
}

fn mem(fx: &Fx) -> Memory {
    Memory { root: fx.root.clone(), src: fx.src.clone() }
}

fn call(m: &Memory, tool: &str, args: &Value) -> (bool, String) {
    let o = m.call(tool, args);
    (o.error, o.text)
}

#[test]
fn team_files_are_indexed_as_scope_team_and_filtered_by_dept() {
    let mut fx = Fx::new();
    fx.team("pricing.md", &fact("Pricing", "price", "project", "24 SAR a student.\n").replace("metadata:", "dept: sales\nmetadata:"));
    fx.team("welcome.md", &fact("Welcome", "hello", "reference", "Welcome to the team.\n"));
    fx.team("MEMORY.md", "# index\n\n- not a fact\n");
    fx.me("mine.md", &fact("Mine", "m", "user", "Mine alone."));
    fx.reindex();
    let team = fx.store.list(Some("team"), false).unwrap();
    let mut slugs: Vec<&str> = team.iter().map(|r| r.slug.as_str()).collect();
    slugs.sort_unstable();
    assert_eq!(slugs, ["pricing", "welcome"], "MEMORY.md is not a fact");
    assert_eq!(fx.store.list(Some("me"), false).unwrap().len(), 1);
    let scopes = vec!["team".to_owned()];
    let sales = recall(&fx.store, "pricing welcome", &scopes, Some("sales"), 5, T).unwrap();
    assert_eq!(sales.len(), 2, "a row without a dept belongs to all");
    let support = recall(&fx.store, "pricing welcome", &scopes, Some("support"), 5, T).unwrap();
    assert_eq!(support.iter().map(|r| r.row.slug.as_str()).collect::<Vec<_>>(), ["welcome"]);
}

#[test]
fn a_conflict_copy_is_not_a_second_fact() {
    let mut fx = Fx::new();
    fx.team("pricing.md", &fact("Pricing", "price", "project", "24 SAR a student."));
    fx.team("pricing conflict abdout 2026-12-11 0930.md", &fact("Pricing", "price", "project", "26 SAR a student."));
    fx.reindex();
    let team = fx.store.list(Some("team"), false).unwrap();
    assert_eq!(team.len(), 1);
    assert_eq!(team[0].slug, "pricing");
    let err = spot(&fx.src, "/memories/team/pricing conflict abdout 2026-12-11 0930.md", false);
    assert!(err.is_err(), "the MCP refuses to touch a conflict copy");
}

#[test]
fn an_arabic_title_is_written_with_an_ascii_file_name() {
    let fx = Fx::new();
    let c = cand("school-calendar", "تقويم المدرسة", "يبدأ العام الدراسي في سبتمبر.");
    let Decision::Add { id } = write_scoped(&fx.store, &fx.src, Some("team"), &c, T).unwrap() else { panic!("not an add") };
    let row = fx.store.row(id).unwrap().unwrap();
    assert_eq!(row.scope, "team");
    let file = team_dir(&fx).join("school-calendar.md");
    assert_eq!(row.source.as_deref(), Some(file.display().to_string().as_str()));
    assert!(fs::read_to_string(file).unwrap().contains("تقويم المدرسة"));
    assert!(crate::notes::store::check_path("memory/school-calendar.md").is_ok());
    assert!(!fx.src.me.join("school-calendar.md").exists());
}

#[test]
fn a_secret_is_refused_for_the_team_and_nothing_is_written() {
    let fx = Fx::new();
    let c = cand("keys", "Keys", "the key is sk-abcdefghijklmnopqrstuvwxyz0123");
    let err = write_scoped(&fx.store, &fx.src, Some("team"), &c, T).unwrap_err().to_string();
    assert!(err.contains("API key"), "{err}");
    assert!(!team_dir(&fx).exists() || tree(team_dir(&fx)).is_empty());
    assert!(write_scoped(&fx.store, &fx.src, Some("org"), &cand("x", "X", "y"), T).is_err());
    assert!(write_scoped(&fx.store, &fx.src, Some("everyone"), &cand("x", "X", "y"), T).is_err());
}

#[test]
fn a_team_write_is_not_a_noop_against_a_fact_of_me() {
    let fx = Fx::new();
    let c = cand("pilot-price", "Pilot price", "24 SAR a student.");
    let Decision::Add { id: mine } = write_scoped(&fx.store, &fx.src, Some("me"), &c, T).unwrap() else { panic!() };
    let Decision::Add { id: shared } = write_scoped(&fx.store, &fx.src, Some("team"), &c, T).unwrap() else { panic!("the team gets its own copy") };
    assert_ne!(mine, shared);
    assert_eq!(write_scoped(&fx.store, &fx.src, Some("team"), &c, T).unwrap(), Decision::Noop { id: shared });
    assert_eq!(fx.store.list(Some("team"), false).unwrap().len(), 1);
    assert_eq!(fx.store.list(Some("me"), false).unwrap().len(), 1);
}

#[test]
fn a_retired_team_fact_stays_on_disk_and_leaves_recall_and_the_rebuild() {
    let mut fx = Fx::new();
    let Decision::Add { id } = write_scoped(&fx.store, &fx.src, Some("team"), &cand("old-plan", "Old plan", "Use the old plan."), T).unwrap() else { panic!() };
    forget_any(&fx.store, &fx.src, id, T + 60).unwrap();
    let file = team_dir(&fx).join("old-plan.md");
    let text = fs::read_to_string(&file).unwrap();
    assert!(text.contains(&format!("valid_to: {}", T + 60)), "{text}");
    assert_eq!(fx.store.list(Some("team"), false).unwrap().len(), 0);
    assert_eq!(recall(&fx.store, "old plan", &[], None, 5, T + 120).unwrap().len(), 0);
    fx.reindex();
    assert!(fx.store.list(Some("team"), false).unwrap().is_empty(), "the closed fact stays closed after a rebuild");
    assert_eq!(fx.store.list(Some("team"), true).unwrap().len(), 1);
    // a fact of me is not retired, and a team fact only through its own folder
    let me = fx.me("mine.md", &fact("Mine", "m", "user", "Mine."));
    fx.reindex();
    let row = fx.store.list(Some("me"), false).unwrap().into_iter().next().unwrap();
    assert!(retire_in(&fx.store, team_dir(&fx), row.id, T).is_err());
    assert!(me.exists());
}

#[test]
fn a_team_fact_can_be_pinned_in_the_index() {
    let fx = Fx::new();
    let Decision::Add { id } = write_scoped(&fx.store, &fx.src, Some("team"), &cand("rule", "House rule", "Be kind."), T).unwrap() else { panic!() };
    let before = fs::read(team_dir(&fx).join("rule.md")).unwrap();
    crate::memory::actions::pin_in(&fx.store, &fx.src.me, id, true).unwrap();
    assert!(fx.store.row(id).unwrap().unwrap().pinned);
    assert_eq!(fs::read(team_dir(&fx).join("rule.md")).unwrap(), before, "a pin never edits a shared file");
}

#[test]
fn the_sleep_pass_leaves_the_team_folder_byte_identical() {
    let mut fx = Fx::new();
    fx.team("a.md", &fact("Pilot price for schools", "24 SAR", "project", "24 SAR a student, billed in four parts."));
    fx.team("b.md", &fact("Pilot price for schools now", "26 SAR", "project", "26 SAR."));
    let old = fx.team("c.md", &fact("Old thing", "x", "project", "Very old."));
    age(&old, 900);
    fx.me("m.md", &fact("Mine", "m", "user", "Mine."));
    fx.reindex();
    let before = tree(team_dir(&fx));
    sleep(&mut fx.store, &fx.src, &fx.root, crate::memory::files::now() + 400 * 86_400, false).unwrap();
    assert_eq!(tree(team_dir(&fx)), before);
}

#[test]
fn a_removed_team_file_leaves_the_index_at_the_next_rebuild() {
    let mut fx = Fx::new();
    let gone = fx.team("gone.md", &fact("Gone", "g", "project", "Soon removed."));
    fx.team("stays.md", &fact("Stays", "s", "project", "Stays."));
    fx.reindex();
    assert_eq!(fx.store.list(Some("team"), false).unwrap().len(), 2);
    fs::remove_file(gone).unwrap();
    fx.reindex();
    let left = fx.store.list(Some("team"), false).unwrap();
    assert_eq!(left.iter().map(|r| r.slug.as_str()).collect::<Vec<_>>(), ["stays"]);
}

#[test]
fn the_notes_list_hides_the_memory_folder_but_the_sync_still_carries_it() {
    let fx = Fx::new();
    let root = fx.root.parent().unwrap().join("notes");
    fs::create_dir_all(root.join("memory")).unwrap();
    fs::write(root.join("memory/fact.md"), "# Fact\n\nteam fact").unwrap();
    fs::write(root.join("2026-12-11 plain.md"), "# Plain\n\nan ordinary note").unwrap();
    let listed = crate::notes::store::list_in(&root);
    assert_eq!(listed.len(), 1);
    assert!(listed[0].path.ends_with("plain.md"));
    let carried: Vec<String> = crate::notes::store::scan(&root).into_iter().map(|l| l.path).collect();
    assert!(carried.contains(&"memory/fact.md".to_owned()), "{carried:?}");
}

#[test]
fn the_mcp_team_folder_creates_views_renames_and_retires() {
    let fx = Fx::new();
    let m = mem(&fx);
    let (e, t) = call(&m, "create", &json!({ "path": "/memories/team/launch-plan.md", "file_text": "---\nname: Launch plan\ntype: project\n---\n\nLaunch in January." }));
    assert!(!e, "{t}");
    assert!(t.contains("/memories/team/launch-plan.md"), "{t}");
    assert!(team_dir(&fx).join("launch-plan.md").exists() && !fx.src.me.join("launch-plan.md").exists());
    let (e, shown) = call(&m, "view", &json!({ "path": "/memories/team/launch-plan.md" }));
    assert!(!e && shown.contains("Launch in January.") && shown.contains("read-write"), "{shown}");
    assert!(call(&m, "view", &json!({ "path": "/memories/team" })).1.contains("launch-plan.md"));
    let (e, found) = call(&m, "recall", &json!({ "query": "launch plan" }));
    assert!(!e && found.contains("/memories/team/launch-plan.md"), "{found}");
    let (e, t) = call(&m, "rename", &json!({ "old_path": "/memories/team/launch-plan.md", "new_path": "/memories/team/launch.md" }));
    assert!(!e, "{t}");
    // a rename may not cross folders
    let (e, t) = call(&m, "rename", &json!({ "old_path": "/memories/team/launch.md", "new_path": "/memories/me/launch.md" }));
    assert!(e && t.contains("inside its own folder"), "{t}");
    // a conflict copy name and a leak are refused
    let (e, _) = call(&m, "create", &json!({ "path": "/memories/team/x conflict abdout 2026-12-11 0930.md", "file_text": "# X\n\ny" }));
    assert!(e);
    let (e, t) = call(&m, "create", &json!({ "path": "/memories/team/leak.md", "file_text": "# Leak\n\nsk-abcdefghijklmnopqrstuvwxyz0123" }));
    assert!(e && t.contains("API key"), "{t}");
    // delete retires: the file stays
    let (e, t) = call(&m, "delete", &json!({ "path": "/memories/team/launch.md" }));
    assert!(!e && t.contains("Retired"), "{t}");
    let text = fs::read_to_string(team_dir(&fx).join("launch.md")).unwrap();
    assert!(text.contains("valid_to:"), "{text}");
    assert!(call(&m, "recall", &json!({ "query": "launch" })).1.contains("no matching memory"));
}

#[test]
fn a_write_with_no_scope_goes_to_the_team_when_it_has_a_folder_and_to_me_otherwise() {
    let mut fx = Fx::new();
    let Decision::Add { id } = write_scoped(&fx.store, &fx.src, None, &cand("one", "One", "First fact."), T).unwrap() else { panic!() };
    assert_eq!(fx.store.row(id).unwrap().unwrap().scope, "team");
    let Decision::Add { id } = write_scoped(&fx.store, &fx.src, Some(""), &cand("two", "Two", "Second fact."), T).unwrap() else { panic!() };
    assert_eq!(fx.store.row(id).unwrap().unwrap().scope, "team");
    let own = crate::memory::types::Candidate { scope: Some("me".into()), ..cand("three", "Three", "Third fact.") };
    let Decision::Add { id } = write_scoped(&fx.store, &fx.src, None, &own, T).unwrap() else { panic!() };
    assert_eq!(fx.store.row(id).unwrap().unwrap().scope, "me");
    fx.src.team = None;
    let Decision::Add { id } = write_scoped(&fx.store, &fx.src, None, &cand("four", "Four", "Fourth fact."), T).unwrap() else { panic!() };
    assert_eq!(fx.store.row(id).unwrap().unwrap().scope, "me");
}
