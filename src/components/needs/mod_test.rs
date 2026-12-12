use super::{chats::*, gh::*, types::Need};
use std::fs;

fn assistant(text: &str) -> String {
    serde_json::json!({"type":"assistant","message":{"content":[{"type":"text","text":text}]}}).to_string()
}

#[test]
fn a_last_question_waits() {
    assert_eq!(last_turn(&assistant("Which one do you want?")), Last::Question);
    assert_eq!(last_turn(&assistant("أي واحد تريد؟")), Last::Question);
    assert_eq!(last_turn(&assistant("pick:\n```kun-questions\n[]\n```")), Last::Question);
    assert_eq!(last_turn(&assistant("Done.")), Last::Other);
}

#[test]
fn a_later_user_line_or_tool_call_means_the_run_went_on() {
    let user = serde_json::json!({"type":"user","message":{"content":"yes"}}).to_string();
    assert_eq!(last_turn(&format!("{}\n{user}", assistant("Sure?"))), Last::Other);
    let tool = serde_json::json!({"type":"assistant","message":{"content":[{"type":"text","text":"Ok?"},{"type":"tool_use","name":"Bash"}]}}).to_string();
    assert_eq!(last_turn(&tool), Last::Other);
    // a half line from the cut and a side chain are skipped
    let side = serde_json::json!({"type":"user","isSidechain":true}).to_string();
    assert_eq!(last_turn(&format!("{{\"typ\n{}\n{side}", assistant("Ready?"))), Last::Question);
}

#[test]
fn questions_come_from_recent_sessions_with_a_transcript() {
    let machine = tempfile::tempdir().unwrap();
    let projects = tempfile::tempdir().unwrap();
    crate::sessions::upsert_in(machine.path(), "s-1", "Fix it", "tech", None, crate::driver::DriverKind::Claude, None, None, None).unwrap();
    crate::sessions::upsert_in(machine.path(), "s-2", "Quiet", "tech", None, crate::driver::DriverKind::Claude, None, None, None).unwrap();
    let dir = projects.path().join("-Users-x-repo");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("s-1.jsonl"), assistant("Shall I go on?")).unwrap();
    fs::write(dir.join("s-2.jsonl"), assistant("All done.")).unwrap();
    let now = crate::sessions::list_in(machine.path()).unwrap()[0].updated_at;
    let found = questions_in(machine.path(), projects.path(), now).unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].session.as_deref(), Some("s-1"));
    assert_eq!(found[0].kind, "chat-question");
}

#[test]
fn iso_times_become_epoch_seconds() {
    assert_eq!(epoch_of("1970-01-02T00:00:01Z"), 86_401);
    assert_eq!(epoch_of("2026-12-11T10:00:00Z"), 1_796_983_200);
}

#[test]
fn a_bad_time_is_zero() {
    assert_eq!(epoch_of(""), 0);
}

fn need(id: &str, kind: &str) -> Need {
    Need { id: id.into(), kind: kind.into(), title: "t".into(), source: id.into(), at: 1, ..Need::default() }
}

#[test]
fn parse_reads_the_search_json_and_keeps_only_github_links() {
    let json = r#"[{"number":7,"title":"Ship it","url":"https://github.com/databayt/kun/issues/7","repository":{"name":"kun","nameWithOwner":"databayt/kun"},"labels":[{"name":"needs-human"}],"updatedAt":"2026-12-11T10:00:00Z"},
                   {"number":8,"title":"Odd","url":"javascript:alert(1)","repository":{"nameWithOwner":"databayt/mkan"},"labels":[],"updatedAt":""}]"#;
    let rows = parse(json).unwrap();
    assert_eq!(rows[0].id, "issue:kun#7");
    assert_eq!(rows[0].kind, "issue-human");
    assert_eq!(rows[1].id, "issue:mkan#8");
    assert_eq!(rows[1].url, None);
    assert!(parse("nope").is_err());
}

#[test]
fn merge_dedupes_and_needs_human_wins() {
    let out = merge(vec![vec![need("a", "issue-review"), need("b", "issue-review")], vec![need("a", "issue-human")]]);
    assert_eq!(out.len(), 2);
    assert_eq!(out[0].kind, "issue-human");
}

#[test]
fn a_chat_older_than_a_week_is_not_looked_at() {
    let machine = tempfile::tempdir().unwrap();
    let projects = tempfile::tempdir().unwrap();
    crate::sessions::upsert_in(machine.path(), "s-1", "Fix it", "tech", None, crate::driver::DriverKind::Claude, None, None, None).unwrap();
    let dir = projects.path().join("-Users-x-repo");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("s-1.jsonl"), assistant("Shall I go on?")).unwrap();
    let updated = crate::sessions::list_in(machine.path()).unwrap()[0].updated_at;
    assert_eq!(questions_in(machine.path(), projects.path(), updated + 6 * 24 * 3600).unwrap().len(), 1);
    assert_eq!(questions_in(machine.path(), projects.path(), updated + 8 * 24 * 3600).unwrap().len(), 0);
}
