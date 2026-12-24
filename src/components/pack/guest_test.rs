use std::fs;

use super::*;
use crate::pack::{Sub, info_in, meta_from};

/// A made-up pack in the shape a repo writes it: every title is `{ar, en}`.
const PACK: &str = r#"{
  "name": "studio", "title": {"ar": "ورشة", "en": "Workshop"}, "description": {"ar": "وصف", "en": "Words"},
  "roles": ["A"], "labels": ["x"], "repos": ["sajiyah", "kun"],
  "subs": [
    {"name": "one", "title": {"ar": "أول", "en": "One"}, "description": {"en": "d"}, "order": 1, "blocks": []},
    {"name": "two", "title": {"en": "Two"}}, {"name": "three", "title": {"ar": "ثالث"}},
    {"name": "four", "title": "Four", "title_ar": "رابع"}, {"name": "five", "title": {"ar": "خامس", "en": "Five"}},
    {"name": "six", "title": {"en": "Six"}}, {"name": "seven", "title": {"en": "Seven"}},
    {"name": "../bad", "title": {"en": "Bad"}}, {"name": "untitled", "title": {}}
  ]
}"#;

fn write(path: &Path, text: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, text).unwrap();
}

fn clone_in(root: &Path) -> PathBuf {
    let clone = root.join("sajiyah");
    write(&clone.join("departments/studio/pack.json"), PACK);
    write(&clone.join("departments/studio/prompt.md"), "# Workshop");
    write(&clone.join(".agents/skills/weave/SKILL.md"), "---\nname: weave\n---");
    write(&clone.join(".agents/skills/not-a-skill/x.md"), "x");
    write(&clone.join(".claude/agents/weaver.md"), "w");
    clone
}

#[test]
fn a_pack_with_titles_in_two_languages_gives_all_its_parts() {
    let root = tempfile::tempdir().unwrap();
    let meta = meta_from(&clone_in(root.path()), root.path(), "studio").unwrap();
    assert_eq!((meta.title_en.as_deref(), meta.title_ar.as_deref()), (Some("Workshop"), Some("ورشة")));
    assert_eq!(meta.subs.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["one", "two", "three", "four", "five", "six", "seven"]);
    let named = |n: &str| -> &Sub { meta.subs.iter().find(|s| s.name == n).unwrap() };
    assert_eq!((named("one").title.as_str(), named("one").title_ar.as_deref()), ("One", Some("أول")));
    assert_eq!(named("three").title, "ثالث", "one language stands in for the other");
    assert_eq!((named("four").title.as_str(), named("four").title_ar.as_deref()), ("Four", Some("رابع")));
}

#[test]
fn only_the_repo_in_the_table_brings_a_department() {
    assert_eq!(department_of_repo("sajiyah"), Some("studio"));
    assert_eq!((department_of_repo("hogwarts"), repo_of_department("tech")), (None, None));
    let (a, b) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
    let roots = [a.path().to_path_buf(), b.path().to_path_buf()];
    assert_eq!(clone_under(&roots, "sajiyah"), None);
    // A folder of that name without the department is not it; the next root is looked at.
    fs::create_dir_all(a.path().join("sajiyah")).unwrap();
    let clone = clone_in(b.path());
    assert_eq!(clone_under(&roots, "sajiyah"), Some(clone));
    assert_eq!(clone_under(&roots, "hogwarts"), None);
    // The company's departments are kun's, wherever the clones are.
    assert_eq!(source_of(a.path(), "tech"), a.path());
    assert!(info_in(a.path(), "tech").is_ok());
}

#[test]
fn a_run_reads_the_repo_rules_and_its_part_first() {
    let line = read_first("studio", Some("one")).unwrap();
    assert!(line.contains("`AGENTS.md`") && line.contains("departments/studio/prompt.md") && line.contains("departments/studio/one/unit.json"), "{line}");
    assert!(!read_first("studio", Some("../x")).unwrap().contains(".."));
    assert_eq!(read_first("tech", Some("web")), None);
}

#[test]
fn the_tools_are_linked_for_the_chosen_repo_and_removed_after() {
    let root = tempfile::tempdir().unwrap();
    let (clone, dir) = (clone_in(root.path()), root.path().join("ws"));
    write(&dir.join(".claude/skills/mine/SKILL.md"), "mine");
    link_tools_from(&clone, &dir, true).unwrap();
    link_tools_from(&clone, &dir, true).unwrap();
    assert!(dir.join(".claude/skills/weave/SKILL.md").is_file());
    assert!(dir.join(".claude/agents/weaver.md").is_file());
    assert!(!dir.join(".claude/skills/not-a-skill").exists());
    link_tools_from(&clone, &dir, false).unwrap();
    assert!(!dir.join(".claude/skills/weave").exists());
    assert!(dir.join(".claude/skills/mine/SKILL.md").is_file(), "a person's own skill stays");
    assert!(clone.join(".agents/skills/weave/SKILL.md").is_file(), "the clone is untouched");
}

#[test]
fn a_repos_department_brings_its_own_settings_menu() {
    let root = tempfile::tempdir().unwrap();
    let clone = clone_in(root.path());
    assert!(gear_in(&clone, "studio").is_none(), "no file, no menu");
    let file = clone.join("departments/studio/gear.json");
    write(&file, r#"{"tabs": []}"#);
    assert!(gear_in(&clone, "studio").is_none(), "a menu with no tabs is none");
    write(&file, r#"{"tabs": [{"id": "a", "label": {"ar": "أ", "en": "A"}, "source": "repo-loop"}]}"#);
    assert_eq!(gear_in(&clone, "studio").unwrap()["tabs"][0]["source"], "repo-loop");
    // The company's departments are never asked here.
    assert!(gear("tech", None).is_none());
    let other = gear("studio", Some("hogwarts")).unwrap().unwrap_err();
    assert_eq!(other.to_string(), "no settings", "the menu belongs to its own repo, and the gear stays quiet");
}
