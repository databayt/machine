//! A plan changed before Accept: the edits, the numbers after a dropped step, and a refusal that changes nothing.

use serde_json::json;

use super::*;
use crate::gabriel::plans::save_plan;

fn steps() -> Value {
    json!([
        { "title": "read", "acceptance": "a note", "dept": "rnd", "lane": "research" },
        { "title": "build", "acceptance": "it runs", "sub": "web", "dept": "tech", "formula": "feature-web", "tool": "figma", "lane": "build", "depends_on": [1] },
        { "title": "post", "acceptance": "a link", "dept": "marketing", "lane": "build", "depends_on": [2, "1"] },
    ])
}

fn edit(n: u32) -> StepEdit {
    StepEdit { n, title: None, acceptance: None, dept: None, lane: None, agent: None, drop: false }
}

#[test]
fn an_edit_changes_what_it_names_only() {
    let out = edited(&steps(), &[StepEdit { title: Some(" write ".into()), lane: Some("free".into()), ..edit(2) }]).unwrap();
    assert_eq!((out[1]["title"].as_str(), out[1]["lane"].as_str(), out[1]["formula"].as_str()), (Some("write"), Some("free"), Some("feature-web")));
    assert_eq!(out[0]["title"], "read");
    let out = edited(&steps(), &[StepEdit { dept: Some("video".into()), ..edit(2) }]).unwrap();
    assert_eq!(out[1]["dept"], "video");
    assert!(["sub", "formula", "tool"].iter().all(|k| out[1].get(k).is_none()), "the old department's own things go");
    assert!(edited(&steps(), &[edit(9)]).is_err() && edited(&steps(), &[edit(0)]).is_err());
}

#[test]
fn another_agent_only_reads() {
    let agent = |n, lane: Option<&str>| StepEdit { agent: Some("codex".into()), lane: lane.map(str::to_owned), ..edit(n) };
    assert_eq!(edited(&steps(), &[agent(1, None)]).unwrap()[0]["agent"], "codex");
    assert!(edited(&steps(), &[agent(1, Some("build"))]).unwrap()[0].get("agent").is_none());
    assert!(edited(&steps(), &[agent(2, None)]).unwrap()[1].get("agent").is_none());
}

#[test]
fn a_dropped_step_hands_on_what_it_waited_for() {
    let out = edited(&steps(), &[StepEdit { drop: true, ..edit(2) }]).unwrap();
    assert_eq!(out.as_array().unwrap().len(), 2);
    assert_eq!((out[1]["title"].as_str(), &out[1]["depends_on"]), (Some("post"), &json!([1])));
    let out = edited(&steps(), &[StepEdit { drop: true, ..edit(1) }]).unwrap();
    assert_eq!((&out[0]["depends_on"], &out[1]["depends_on"]), (&json!([]), &json!([1])));
}

#[tokio::test]
async fn kun_checks_the_change_and_a_refusal_keeps_the_plan() {
    let dir = tempfile::tempdir().unwrap();
    let id = save_plan(dir.path(), "a flow", Some("kun"), steps()).unwrap();
    let change = [StepEdit { title: Some("write".into()), ..edit(1) }];
    let no = revise(dir.path(), &id, &change, |_| async { Ok((r#"{"ok":false,"errors":["step 1: no title"]}"#.to_owned(), String::new(), false)) }).await.unwrap();
    assert_eq!((no.id.as_str(), no.errors.len()), ("", 1));
    assert_eq!(load_plan(dir.path(), &id).unwrap().raw, steps());
    let yes = revise(dir.path(), &id, &change, |args| async move {
        assert!(args.contains(&"--dry".to_owned()), "nothing is opened");
        Ok((r#"{"ok":true,"steps":[],"order":[],"raw":[]}"#.to_owned(), String::new(), true))
    })
    .await
    .unwrap();
    assert_eq!((yes.id, yes.ask.as_str()), (id.clone(), "a flow"));
    assert_eq!(load_plan(dir.path(), &id).unwrap().raw[0]["title"], "write");
    assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 1, "no file is left behind");
}
