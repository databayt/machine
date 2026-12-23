#![allow(clippy::assert_is_empty)] // `assert!(x.is_empty())` reads right; the lint's `assert_eq!(x, [] as [T; 0])` needs Debug + PartialEq on every element type

use super::*;
use std::{fs, path::Path, time::SystemTime};

use super::{storage::*, validation::*};
use crate::driver::DriverKind;

#[test]
fn empty_when_no_file() {
    let d = tempfile::tempdir().unwrap();
    assert!(list_in(d.path()).unwrap().is_empty());
}

#[test]
fn upsert_keeps_title_and_bumps_time() {
    let d = tempfile::tempdir().unwrap();
    let a = upsert_in(
        d.path(),
        "abc-1",
        "  عرض   سعر  ",
        "sales",
        None,
        DriverKind::Claude,
        None,
        None,
        None,
    )
    .unwrap();
    assert_eq!(a.title, "عرض سعر");
    let b = upsert_in(d.path(), "abc-1", "ignored", "sales", None, DriverKind::Claude, None, None, None).unwrap();
    assert_eq!((b.title.as_str(), b.created_at), ("عرض سعر", a.created_at));
    assert_eq!(list_in(d.path()).unwrap().len(), 1);
}

#[test]
fn rename_get_delete() {
    let d = tempfile::tempdir().unwrap();
    upsert_in(d.path(), "s1", "one", "sales", None, DriverKind::Codex, None, None, None).unwrap();
    assert_eq!(rename_in(d.path(), "s1", "two").unwrap().title, "two");
    assert_eq!(get_in(d.path(), "s1").unwrap().driver, DriverKind::Codex);
    delete_in(d.path(), "s1").unwrap();
    assert!(matches!(
        get_in(d.path(), "s1"),
        Err(SessionsError::NotFound)
    ));
    assert!(matches!(
        delete_in(d.path(), "s1"),
        Err(SessionsError::NotFound)
    ));
}

#[test]
fn validates_input() {
    let d = tempfile::tempdir().unwrap();
    for id in ["", "a/b", "../x", "a b"] {
        assert!(
            matches!(
                upsert_in(d.path(), id, "t", "sales", None, DriverKind::Claude, None, None, None),
                Err(SessionsError::BadId)
            ),
            "{id}"
        );
    }
    assert!(matches!(
        upsert_in(d.path(), "ok", "   ", "sales", None, DriverKind::Claude, None, None, None),
        Err(SessionsError::BadTitle)
    ));
    assert!(matches!(
        rename_in(d.path(), "ok", "a\u{7}b"),
        Err(SessionsError::BadTitle)
    ));
}

#[test]
fn damaged_file_is_reported_not_overwritten() {
    let d = tempfile::tempdir().unwrap();
    fs::write(d.path().join("sessions.json"), "{oops").unwrap();
    assert!(matches!(
        upsert_in(d.path(), "s1", "t", "sales", None, DriverKind::Claude, None, None, None),
        Err(SessionsError::Corrupt(_))
    ));
    assert_eq!(
        fs::read_to_string(d.path().join("sessions.json")).unwrap(),
        "{oops"
    );
}

#[test]
fn newest_first() {
    let d = tempfile::tempdir().unwrap();
    let mk = |id: &str, at: u64| Session {
        id: id.into(),
        title: id.into(),
        department: "sales".into(),
        repo: None,
        driver: DriverKind::Claude,
        task: None,
        sub: None,
        block: None,
        private: false,
        cited: false,
        plain: false,
        created_at: at,
        updated_at: at,
    };
    write(d.path(), vec![mk("old", 1), mk("new", 9)]).unwrap();
    let ids: Vec<_> = list_in(d.path())
        .unwrap()
        .into_iter()
        .map(|s| s.id)
        .collect();
    assert_eq!(ids, ["new", "old"]);
}

#[test]
fn a_session_stores_its_repo_and_keeps_it() {
    let d = tempfile::tempdir().unwrap();
    let a = upsert_in(d.path(), "r1", "t", "tech", Some("kun"), DriverKind::Claude, None, None, None).unwrap();
    assert_eq!(a.repo.as_deref(), Some("kun"));
    // A later turn from another context does not rewrite where the session started.
    let b = upsert_in(d.path(), "r1", "t", "tech", None, DriverKind::Claude, None, None, None).unwrap();
    assert_eq!(b.repo.as_deref(), Some("kun"));
    assert_eq!(get_in(d.path(), "r1").unwrap().repo.as_deref(), Some("kun"));
    // Older files without the field still load.
    fs::write(
        d.path().join("sessions.json"),
        r#"{"sessions":[{"id":"o","title":"t","department":"sales","driver":"claude","created_at":1,"updated_at":1}]}"#,
    )
    .unwrap();
    assert_eq!(get_in(d.path(), "o").unwrap().repo, None);
}

#[test]
fn the_cli_folder_is_the_path_with_dashes() {
    assert_eq!(project_slug(Path::new("/Users/abdout/kun")), "-Users-abdout-kun");
    assert_eq!(
        project_slug(Path::new("/Users/abdout/.kun/machine/business")),
        "-Users-abdout--kun-machine-business"
    );
}

fn transcript(dir: &Path, id: &str, lines: &[&str], age_secs: u64) {
    let path = dir.join(format!("{id}.jsonl"));
    std::fs::write(&path, lines.join("\n")).unwrap();
    let at = SystemTime::now() - std::time::Duration::from_secs(age_secs);
    std::fs::File::options().write(true).open(&path).unwrap().set_modified(at).unwrap();
}

#[test]
fn cli_sessions_list_newest_first_with_the_first_typed_prompt() {
    let projects = tempfile::tempdir().unwrap();
    let cwd = Path::new("/Users/x/hogwarts");
    let dir = projects.path().join("-Users-x-hogwarts");
    std::fs::create_dir_all(&dir).unwrap();
    let hook = r#"{"type":"attachment","attachment":{"type":"hook_success","content":"x"}}"#;
    let caveat = r#"{"type":"user","isMeta":true,"message":{"role":"user","content":"<local-command-caveat>c</local-command-caveat>"}}"#;
    let wrapper = r#"{"type":"user","message":{"role":"user","content":"<command-name>/clear</command-name>"}}"#;
    let typed = r#"{"type":"user","message":{"role":"user","content":"  fix the\n login   page "}}"#;
    let parts = r#"{"type":"user","message":{"role":"user","content":[{"type":"text","text":"اكتب عرض سعر"}]}}"#;
    transcript(&dir, "old-1", &[hook, caveat, wrapper, typed], 300);
    transcript(&dir, "new-2", &[hook, parts], 10);
    std::fs::write(dir.join("notes.txt"), "x").unwrap();
    std::fs::write(dir.join("bad id.jsonl"), "x").unwrap();
    let out = cli_sessions_in(projects.path(), cwd);
    assert_eq!(out.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(), ["new-2", "old-1"]);
    assert_eq!(out[0].title, "اكتب عرض سعر");
    assert_eq!(out[1].title, "fix the login page");
    assert!(out[0].updated_at > out[1].updated_at);
    // Another folder, or none at all, lists nothing.
    assert!(cli_sessions_in(projects.path(), Path::new("/Users/x/mkan")).is_empty());
}

#[test]
fn cli_titles_are_cut_and_the_list_is_capped() {
    let projects = tempfile::tempdir().unwrap();
    let dir = projects.path().join("-r");
    std::fs::create_dir_all(&dir).unwrap();
    let long = format!(r#"{{"type":"user","message":{{"role":"user","content":"{}"}}}}"#, "w".repeat(200));
    for i in 0_u64..35 {
        transcript(&dir, &format!("s{i:02}"), &[&long], i * 5);
    }
    transcript(&dir, "empty", &[r#"{"type":"mode"}"#], 1000);
    let out = cli_sessions_in(projects.path(), Path::new("/r"));
    assert_eq!(out.len(), 30);
    assert_eq!(out[0].id, "s00");
    assert_eq!(out[0].title.chars().count(), 80);
    assert!(out[0].title.ends_with('…'));
}

#[test]
fn a_session_resumes_only_where_the_cli_kept_it() {
    let projects = tempfile::tempdir().unwrap();
    let dir = projects.path().join("-Users-x-kun");
    std::fs::create_dir_all(&dir).unwrap();
    transcript(&dir, "s1", &["{}"], 1);
    assert!(cli_has_in(projects.path(), Path::new("/Users/x/kun"), "s1"));
    assert!(!cli_has_in(projects.path(), Path::new("/Users/x/kun"), "s2"));
    assert!(!cli_has_in(projects.path(), Path::new("/Users/x/mkan"), "s1"));
    assert!(!cli_has_in(projects.path(), Path::new("/Users/x/kun"), "../s1"));
}

#[test]
fn an_old_file_without_task_loads() {
    let d = tempfile::tempdir().unwrap();
    fs::write(
        d.path().join("sessions.json"),
        r#"{"sessions":[{"id":"o1","title":"t","department":"tech","driver":"claude","created_at":1,"updated_at":2}]}"#,
    )
    .unwrap();
    let s = get_in(d.path(), "o1").unwrap();
    assert_eq!(s.task, None);
    // And an absent task is not written back as null.
    let json = serde_json::to_string(&s).unwrap();
    assert!(!json.contains("task"), "{json}");
}

#[test]
fn a_session_keeps_its_task_across_later_touches() {
    let d = tempfile::tempdir().unwrap();
    let a = upsert_in(d.path(), "k1", "t", "tech", None, DriverKind::Claude, Some("kun#12"), None, None).unwrap();
    assert_eq!(a.task.as_deref(), Some("kun#12"));
    // A later touch without a task does not erase it, and one with another task does not rewrite it.
    let b = upsert_in(d.path(), "k1", "t", "tech", None, DriverKind::Claude, None, None, None).unwrap();
    assert_eq!(b.task.as_deref(), Some("kun#12"));
    let c = upsert_in(d.path(), "k1", "t", "tech", None, DriverKind::Claude, Some("kun#99"), None, None).unwrap();
    assert_eq!(c.task.as_deref(), Some("kun#12"));
    assert_eq!(get_in(d.path(), "k1").unwrap().task.as_deref(), Some("kun#12"));
}

#[test]
fn a_task_is_adopted_by_a_session_that_had_none() {
    let d = tempfile::tempdir().unwrap();
    upsert_in(d.path(), "k2", "t", "tech", None, DriverKind::Claude, None, None, None).unwrap();
    let b = upsert_in(d.path(), "k2", "t", "tech", None, DriverKind::Claude, Some("t-42"), None, None).unwrap();
    assert_eq!(b.task.as_deref(), Some("t-42"));
}

#[test]
fn a_junk_task_is_dropped() {
    assert_eq!(clean_task("  kun#12 "), Some("kun#12".into()));
    assert_eq!(clean_task(""), None);
    assert_eq!(clean_task("a b"), None);
    assert_eq!(clean_task("x;rm"), None);
    assert_eq!(clean_task(&"a".repeat(129)), None);
}

#[test]
fn a_session_stores_sub_and_block_and_keeps_them() {
    let d = tempfile::tempdir().unwrap();
    let a = upsert_in(d.path(), "b1", "t", "sales", Some("hogwarts"), DriverKind::Claude, None, Some("outreach"), Some("admission")).unwrap();
    assert_eq!((a.sub.as_deref(), a.block.as_deref()), (Some("outreach"), Some("admission")));
    // A later touch without them never erases them, and one with others does not rewrite them.
    let b = upsert_in(d.path(), "b1", "t", "sales", None, DriverKind::Claude, None, None, None).unwrap();
    assert_eq!((b.sub.as_deref(), b.block.as_deref()), (Some("outreach"), Some("admission")));
    let c = upsert_in(d.path(), "b1", "t", "sales", None, DriverKind::Claude, None, Some("other"), Some("finance")).unwrap();
    assert_eq!((c.sub.as_deref(), c.block.as_deref()), (Some("outreach"), Some("admission")));
}

#[test]
fn a_session_adopts_sub_and_block_it_had_none_of() {
    let d = tempfile::tempdir().unwrap();
    upsert_in(d.path(), "b2", "t", "sales", None, DriverKind::Claude, None, None, None).unwrap();
    let b = upsert_in(d.path(), "b2", "t", "sales", None, DriverKind::Claude, None, Some("outreach"), None).unwrap();
    assert_eq!((b.sub.as_deref(), b.block.as_deref()), (Some("outreach"), None));
    let c = upsert_in(d.path(), "b2", "t", "sales", None, DriverKind::Claude, None, None, Some("admission")).unwrap();
    assert_eq!((c.sub.as_deref(), c.block.as_deref()), (Some("outreach"), Some("admission")));
}

#[test]
fn set_context_overwrites_and_clears() {
    let d = tempfile::tempdir().unwrap();
    upsert_in(d.path(), "b3", "t", "sales", None, DriverKind::Claude, None, Some("outreach"), Some("admission")).unwrap();
    let a = set_context_in(d.path(), "b3", Some("closing"), Some("finance")).unwrap();
    assert_eq!((a.sub.as_deref(), a.block.as_deref()), (Some("closing"), Some("finance")));
    let b = set_context_in(d.path(), "b3", None, Some("billing")).unwrap();
    assert_eq!((b.sub.as_deref(), b.block.as_deref()), (None, Some("billing")));
    let c = set_context_in(d.path(), "b3", None, None).unwrap();
    assert_eq!((c.sub, c.block), (None, None));
    assert!(matches!(set_context_in(d.path(), "nope", None, None), Err(SessionsError::NotFound)));
}

#[test]
fn bad_sub_and_block_values_are_dropped() {
    assert_eq!(clean_keyword(" admission "), Some("admission".into()));
    assert_eq!(clean_keyword("school-dashboard2"), Some("school-dashboard2".into()));
    for bad in ["", "  ", "Admission", "a b", "a/b", "x_y", "نظام", &"a".repeat(49)] {
        assert_eq!(clean_keyword(bad), None, "{bad}");
    }
    let d = tempfile::tempdir().unwrap();
    let s = upsert_in(d.path(), "b4", "t", "sales", None, DriverKind::Claude, None, Some("Bad Sub"), Some("../x")).unwrap();
    assert_eq!((s.sub.as_deref(), s.block.as_deref()), (None, None));
    let json = serde_json::to_string(&s).unwrap();
    assert!(!json.contains("sub") && !json.contains("block"), "{json}");
}

#[test]
fn an_old_record_without_sub_and_block_still_loads() {
    let d = tempfile::tempdir().unwrap();
    fs::write(
        d.path().join("sessions.json"),
        r#"{"sessions":[{"id":"o","title":"t","department":"sales","repo":"kun","driver":"claude","task":"kun#1","created_at":1,"updated_at":1}]}"#,
    )
    .unwrap();
    let s = get_in(d.path(), "o").unwrap();
    assert_eq!((s.sub, s.block), (None, None));
}

#[test]
fn a_session_marked_private_stays_private_on_every_later_touch() {
    let d = tempfile::tempdir().unwrap();
    let a = upsert_in(d.path(), "p1", "t", "sales", None, DriverKind::Claude, None, None, None).unwrap();
    assert!(!a.private);
    assert!(!is_private_in(d.path(), "p1"));
    mark_private_in(d.path(), "p1").unwrap();
    assert!(is_private_in(d.path(), "p1"));
    // Resuming touches the record again, on any agent: the mark stays.
    let b = upsert_in(d.path(), "p1", "t", "sales", None, DriverKind::Claude, None, None, None).unwrap();
    assert!(b.private);
    mark_private_in(d.path(), "p1").unwrap();
    assert!(get_in(d.path(), "p1").unwrap().private);
    assert!(!is_private_in(d.path(), "other"), "no record is not private");
    assert!(!is_private_in(d.path(), "../bad"));
    assert!(matches!(mark_private_in(d.path(), "other"), Err(SessionsError::NotFound)));
    assert!(matches!(mark_private_in(d.path(), "../bad"), Err(SessionsError::BadId)));
}

#[test]
fn a_chat_keeps_its_worker_and_a_terminal_session_is_claude_code_as_it_is() {
    let d = tempfile::tempdir().unwrap();
    upsert_in(d.path(), "p1", "t", "tech", None, DriverKind::Claude, None, None, None).unwrap();
    assert!(!is_plain_in(d.path(), "p1"), "an older chat stays with its department's lead");
    mark_plain_in(d.path(), "p1").unwrap();
    upsert_in(d.path(), "p1", "t", "tech", None, DriverKind::Claude, None, None, None).unwrap();
    assert!(is_plain_in(d.path(), "p1") && !is_private_in(d.path(), "p1"));
    assert!(is_plain_in(d.path(), "began-in-a-terminal"));
}

#[test]
fn old_session_files_load_as_not_private_and_a_damaged_one_counts_as_private() {
    let d = tempfile::tempdir().unwrap();
    std::fs::write(
        d.path().join("sessions.json"),
        r#"{"sessions":[{"id":"old","title":"t","department":"sales","driver":"claude","created_at":1,"updated_at":2}]}"#,
    )
    .unwrap();
    let s = get_in(d.path(), "old").unwrap();
    assert!(!s.private);
    assert!(!is_private_in(d.path(), "old"));
    // A public record does not write the field; a private one does.
    assert!(!serde_json::to_string(&s).unwrap().contains("private"));
    mark_private_in(d.path(), "old").unwrap();
    // Private work is not a cited client: a Sales chat opened again keeps its long runs and its tasks.
    assert!(!get_in(d.path(), "old").unwrap().cited);
    mark_cited_in(d.path(), "old").unwrap();
    assert!(get_in(d.path(), "old").unwrap().cited);
    assert!(serde_json::to_string(&get_in(d.path(), "old").unwrap()).unwrap().contains(r#""private":true"#));

    std::fs::write(d.path().join("sessions.json"), "{ not json").unwrap();
    assert!(is_private_in(d.path(), "old"), "an unreadable record never lets private work move to a free route");
}
