//! The formula readers on both layouts of kun's `departments/` (databayt/kun#439).

use std::{fs, path::Path};

use super::*;

fn put(path: &Path, id: &str, extra: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, format!("---\n{{\"id\":\"{id}\",\"label\":{{\"en\":\"{id}\",\"ar\":\"x\"}}{extra}}}\n---\nbody\n")).unwrap();
}

fn ids(kun: &Path, dept: &str) -> Vec<String> {
    formulas_in(kun, dept).unwrap().into_iter().map(|f| f.id).collect()
}

/// The old layout: `formulas/<id>.md`.
fn old_kun() -> tempfile::TempDir {
    let kun = tempfile::tempdir().unwrap();
    let d = kun.path().join("departments");
    put(&d.join("sales/formulas/sales.quote.school.md"), "sales.quote.school", "");
    put(&d.join("sales/formulas/sales.lead.qualify.md"), "sales.lead.qualify", "");
    put(&d.join("video/formulas/video.stage.brief.md"), "video.stage.brief", ",\"when\":{\"stage\":\"brief\"}");
    put(&d.join("ceo/formulas/ceo.week.allocate.md"), "ceo.week.allocate", "");
    kun
}

/// The new layout: `<sub>/<word>.md` with a `unit.json` per sub, a root unit for the ceo, and the rename map.
fn new_kun() -> tempfile::TempDir {
    let kun = tempfile::tempdir().unwrap();
    let d = kun.path().join("departments");
    fs::create_dir_all(d.join("_shared")).unwrap();
    fs::write(
        d.join("_shared/renames.json"),
        r#"{"map":{"sales.quote.school":"sales.deals.quote","video.stage.brief":"video.script.brief","ceo.week.allocate":"ceo.allocate"}}"#,
    )
    .unwrap();
    // pack.json lists leads before deals: the sub order is the pack's, not alphabetical.
    fs::create_dir_all(d.join("sales")).unwrap();
    fs::write(d.join("sales/pack.json"), r#"{"name":"sales","subs":[{"name":"leads"},{"name":"deals"}]}"#).unwrap();
    fs::write(d.join("sales/prompt.md"), "You are Sales.\n").unwrap();
    for s in ["leads", "deals"] {
        fs::create_dir_all(d.join("sales").join(s)).unwrap();
        fs::write(d.join("sales").join(s).join("unit.json"), "{}").unwrap();
    }
    put(&d.join("sales/deals/quote.md"), "sales.deals.quote", ",\"order\":2");
    put(&d.join("sales/deals/proposal.md"), "sales.deals.proposal", ",\"order\":1");
    put(&d.join("sales/leads/qualify.md"), "sales.leads.qualify", ",\"was\":\"sales.lead.qualify\",\"order\":1,\"quiz\":[{\"q\":\"x\"}]");
    // a folder without a unit.json is not a sub
    put(&d.join("sales/notes/stray.md"), "sales.notes.stray", "");
    fs::create_dir_all(d.join("video/script")).unwrap();
    fs::write(d.join("video/script/unit.json"), "{}").unwrap();
    put(&d.join("video/script/brief.md"), "video.script.brief", ",\"when\":{\"stage\":\"brief\"}");
    put(&d.join("ceo/allocate.md"), "ceo.allocate", "");
    fs::write(d.join("ceo/unit.json"), "{}").unwrap();
    fs::write(d.join("ceo/prompt.md"), "---\n{\"id\":\"ceo.prompt\"}\n---\n").unwrap();
    kun
}

#[test]
fn formulas_in_reads_the_old_layout_by_id() {
    let kun = old_kun();
    assert_eq!(ids(kun.path(), "sales"), ["sales.lead.qualify", "sales.quote.school"]);
    assert_eq!(ids(kun.path(), "ceo"), ["ceo.week.allocate"]);
    assert_eq!(formulas_in(kun.path(), "video").unwrap()[0].stage.as_deref(), Some("brief"));
}

#[test]
fn formulas_in_reads_the_new_layout_in_sub_then_header_order() {
    let kun = new_kun();
    assert_eq!(ids(kun.path(), "sales"), ["sales.leads.qualify", "sales.deals.proposal", "sales.deals.quote"]);
    assert_eq!(ids(kun.path(), "video"), ["video.script.brief"]);
    // the root unit has no sub folder: its own files, never prompt.md
    assert_eq!(ids(kun.path(), "ceo"), ["ceo.allocate"]);
    assert_eq!(formulas_in(kun.path(), "video").unwrap()[0].stage.as_deref(), Some("brief"));
    assert_eq!(formulas_in(kun.path(), "nope").unwrap(), Vec::new());
}

#[test]
fn formula_path_finds_a_new_id_and_an_old_id_through_the_map() {
    let kun = new_kun();
    let k = kun.path();
    let want = k.join("departments/sales/deals/quote.md");
    assert_eq!(formula_path(k, "sales", "sales.deals.quote"), Some(want.clone()));
    assert_eq!(formula_path(k, "sales", "sales.quote.school"), Some(want));
    assert_eq!(formula_path(k, "ceo", "ceo.allocate"), Some(k.join("departments/ceo/allocate.md")));
    assert_eq!(formula_path(k, "ceo", "ceo.week.allocate"), Some(k.join("departments/ceo/allocate.md")));
    assert_eq!(formula_path(k, "video", "video.stage.brief"), Some(k.join("departments/video/script/brief.md")));
    assert_eq!(formula_path(k, "sales", "sales.deals.nope"), None);
    assert_eq!(formula_path(k, "sales", "../x"), None);
}

#[test]
fn formula_path_old_layout_and_the_embedded_table_without_kuns_map() {
    let old = old_kun();
    assert_eq!(formula_path(old.path(), "sales", "sales.quote.school"), Some(old.path().join("departments/sales/formulas/sales.quote.school.md")));
    assert_eq!(formula_path(old.path(), "sales", "sales.deals.quote"), None);
    let kun = new_kun();
    fs::remove_file(kun.path().join("departments/_shared/renames.json")).unwrap();
    assert!(formula_path(kun.path(), "sales", "sales.quote.school").is_some());
}

#[test]
fn formula_data_reads_either_layout() {
    for (kun, id) in [(old_kun(), "sales.quote.school"), (new_kun(), "sales.quote.school")] {
        assert_eq!(formula_data(kun.path(), "sales", id), None);
    }
    let kun = new_kun();
    put(&kun.path().join("departments/sales/deals/quote.md"), "sales.deals.quote", ",\"data\":\"private\"");
    assert_eq!(formula_data(kun.path(), "sales", "sales.quote.school"), Some(DataClass::Private));
    assert_eq!(formula_data(kun.path(), "sales", "sales.deals.quote"), Some(DataClass::Private));
}

/// A look at a real kun checkout (`KUN_DIR`, else `~/kun`): `cargo test print_formulas_of_kun_dir -- --ignored --nocapture`.
#[test]
#[ignore = "reads the real kun checkout"]
fn print_formulas_of_kun_dir() {
    let kun = kun_dir().unwrap();
    for dept in ["sales", "video", "ceo"] {
        let all = formulas_in(&kun, dept).unwrap();
        println!("{} {dept} ({}): {:?}", kun.display(), all.len(), all.iter().map(|f| f.id.as_str()).collect::<Vec<_>>());
        assert!(!all.is_empty(), "{dept} has no formulas in {}", kun.display());
    }
}
