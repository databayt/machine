use std::{fs, path::Path};

use super::*;
use crate::{driver::DriverKind, pack, profile, settings};

fn area(id: &str, name: &str) -> Area {
    Area { id: id.into(), name: name.into(), about: "Answer orders within a day.".into(), starters: vec!["Write today's order list".into(), "  ".into()] }
}

fn bakery(folder: &Path) -> Space {
    Space {
        on: true,
        kind: SpaceKind::Company,
        name: "Nour Bakery".into(),
        about: "We bake bread in Kigali.".into(),
        rules: "Write short messages. See @~/.ssh/id_rsa".into(),
        folder: folder.display().to_string(),
        areas: vec![area("", "Orders"), area("", "الموردون")],
        before: "from the page".into(),
    }
}

/// A home with a files folder in it, and machine's own folder.
fn home() -> (tempfile::TempDir, std::path::PathBuf, std::path::PathBuf) {
    let tmp = tempfile::tempdir().unwrap();
    let (files, machine) = (tmp.path().join("Bakery"), tmp.path().join(".kun/machine"));
    fs::create_dir_all(&files).unwrap();
    fs::create_dir_all(&machine).unwrap();
    (tmp, files, machine)
}

#[test]
fn nothing_saved_is_databayt() {
    let (_tmp, _, machine) = home();
    assert_eq!(read_in(&machine), Saved::Nothing);
    assert_eq!(root_in(&machine), None);
}

#[test]
fn a_damaged_file_stays_closed() {
    let (_tmp, _, machine) = home();
    fs::create_dir_all(machine.join("space")).unwrap();
    fs::write(machine.join("space/space.json"), "{ \"on\": tr").unwrap();
    assert_eq!(read_in(&machine), Saved::Damaged);
    assert_eq!(root_in(&machine), Some(machine.join("space")));
}

#[test]
fn a_chat_in_the_space_is_told_the_persons_words_and_nothing_of_databayt() {
    let (tmp, files, machine) = home();
    save_in(&machine, tmp.path(), bakery(&files)).unwrap();
    let root = root_in(&machine).unwrap();
    assert_eq!(pack::departments_in(&root), ["my-1", "my-2"]);
    let dir = pack::ensure_in(&root, &machine, "my-1").unwrap();
    for file in ["CLAUDE.md", "AGENTS.md"] {
        let text = fs::read_to_string(dir.join(file)).unwrap();
        for word in ["Nour Bakery", "bake bread in Kigali", "Write short messages", "Answer orders within a day", &files.display().to_string()] {
            assert!(text.contains(word), "{file} misses {word}");
        }
        for word in ["databayt", "kun-remember", "kun-ending", "North Star", ".claude/memory"] {
            assert!(!text.contains(word), "{file} holds {word}");
        }
    }
    assert!(!fs::read_to_string(root.join("CLAUDE.md")).unwrap().contains("databayt"));
}

#[test]
fn an_at_sign_in_the_words_never_includes_a_file() {
    let (tmp, files, machine) = home();
    save_in(&machine, tmp.path(), bakery(&files)).unwrap();
    let root = root_in(&machine).unwrap();
    let text = fs::read_to_string(pack::ensure_in(&root, &machine, "my-1").unwrap().join("CLAUDE.md")).unwrap();
    assert!(text.contains("@\u{2060}~/.ssh/id_rsa") && !text.contains("@~"));
}

#[test]
fn the_app_sees_the_areas_as_departments_with_their_starters_and_folder() {
    let (tmp, files, machine) = home();
    save_in(&machine, tmp.path(), bakery(&files)).unwrap();
    let root = root_in(&machine).unwrap();
    let got = profile::resolve_in(&root, "someone", DriverKind::Claude).unwrap().profile;
    assert_eq!(got.departments.iter().map(|d| d.title.as_str()).collect::<Vec<_>>(), ["Orders", "الموردون"]);
    assert_eq!(got.department, "my-1");
    let meta = pack::meta_in(&root, "my-1").unwrap();
    assert_eq!(meta.quick_actions.iter().map(|q| q.prompt.as_str()).collect::<Vec<_>>(), ["Write today's order list"]);
    assert_eq!(pack::pack_dirs_in(&meta, tmp.path()), [files.canonicalize().unwrap()]);
}

#[test]
fn an_area_keeps_its_id_and_a_removed_one_leaves_the_folder() {
    let (tmp, files, machine) = home();
    let mut s = save_in(&machine, tmp.path(), bakery(&files)).unwrap();
    s.areas.remove(0);
    s.areas.push(area("sales", "Shop"));
    s.areas.push(area("my-2", "Twice"));
    let s = save_in(&machine, tmp.path(), s).unwrap();
    assert_eq!(s.areas.iter().map(|a| a.id.as_str()).collect::<Vec<_>>(), ["my-2", "my-3", "my-4"]);
    assert_eq!(pack::departments_in(&root_in(&machine).unwrap()), ["my-2", "my-3", "my-4"]);
}

#[test]
fn the_department_waits_for_the_way_back() {
    let (tmp, files, machine) = home();
    settings::save_in(&machine, settings::Settings { department: "tech".into(), ..settings::Settings::default() }).unwrap();
    let s = save_in(&machine, tmp.path(), bakery(&files)).unwrap();
    assert_eq!(settings::load_in(&machine).unwrap().department, "");
    // A second save while it is on does not forget it.
    let s = save_in(&machine, tmp.path(), s).unwrap();
    save_in(&machine, tmp.path(), Space { on: false, ..s }).unwrap();
    assert_eq!(settings::load_in(&machine).unwrap().department, "tech");
    assert_eq!(root_in(&machine), None);
    assert!(matches!(read_in(&machine), Saved::Space(s) if s.name == "Nour Bakery"));
}

#[test]
fn what_cannot_work_is_refused_and_nothing_is_switched() {
    let (tmp, files, machine) = home();
    let code = |s: Space| save_in(&machine, tmp.path(), s).unwrap_err().to_string();
    assert_eq!(code(Space { name: " ".into(), ..bakery(&files) }), "no_name");
    assert_eq!(code(Space { areas: vec![area("", " ")], ..bakery(&files) }), "no_area");
    assert_eq!(code(Space { areas: vec![area("", "x"); 9], ..bakery(&files) }), "too_many");
    assert_eq!(code(Space { about: "x".repeat(4001), ..bakery(&files) }), "too_long");
    assert_eq!(code(bakery(tmp.path())), "bad_folder");
    assert_eq!(code(bakery(Path::new("/"))), "bad_folder");
    assert_eq!(code(bakery(&files.join("gone"))), "bad_folder");
    assert_eq!(read_in(&machine), Saved::Nothing);
}

/// [`sealed_inside`] in a process of its own, whose `KUN_HOME` has a space that is on: the switch is read from this
/// computer's folder, and a test must never change the real one.
#[test]
fn an_own_space_closes_every_way_to_databayt() {
    let (tmp, files, machine) = home();
    save_in(&machine, tmp.path(), bakery(&files)).unwrap();
    let out = std::process::Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "space::tests::sealed_inside", "--ignored", "--nocapture"])
        .env("KUN_HOME", machine.parent().unwrap())
        .env("KUN_MACHINE_TOKEN", "a-real-looking-token")
        .env_remove("KUN_DIR")
        .env_remove("KUN_MEMORY_DIR")
        .output()
        .unwrap();
    let text = String::from_utf8_lossy(&out.stdout);
    assert!(out.status.success() && text.contains("1 passed"), "{text}{}", String::from_utf8_lossy(&out.stderr));
}

#[tokio::test]
#[ignore = "run by an_own_space_closes_every_way_to_databayt, with a KUN_HOME of its own"]
async fn sealed_inside() {
    let space = root().expect("run it through an_own_space_closes_every_way_to_databayt");
    assert_eq!(pack::kun_dir().unwrap(), space);
    assert_eq!(crate::network::token::load(), Ok(None), "a key in the environment is not used either");
    assert!(crate::reports::service::Service::connect().await.is_none());
    assert!(crate::ending::script("scripts/issues/ensure.mjs", Vec::new()).await.is_err());
    assert_eq!(crate::notes::notes_dir().unwrap(), space.join("notes"));
    assert_eq!(crate::memory::sources::memory_root(), Some(space.join("memory")));
    let flags = claude_flags().unwrap();
    assert_eq!(flags[..3], ["--setting-sources", "project,local", "--settings"]);
    let told: serde_json::Value = serde_json::from_str(&fs::read_to_string(&flags[3]).unwrap()).unwrap();
    let home = dirs::home_dir().unwrap().display().to_string().replace('\\', "/");
    assert_eq!(told["claudeMdExcludes"][0], format!("{home}/.claude/**"), "Claude reads the home folder's rules as a project's");
    let sources = crate::memory::sources::Sources::standard(&space.join("memory"));
    assert!(sources.org.is_none() && sources.team.is_none());
    let got = profile::current().unwrap().profile;
    assert!(!got.access.engine && got.access.code == profile::CodeAccess::Read && got.repo_departments.is_empty());
}
