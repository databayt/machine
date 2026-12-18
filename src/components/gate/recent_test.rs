use serde_json::json;

use super::{RECENT, recent};
use crate::gate::entries::{Entry, Line};

fn line(id: &str) -> Entry {
    Entry::Line(Line { id: id.to_owned(), raw: format!("words of {id}"), intent: Some("fix".to_owned()), ..Line::default() })
}

fn finish(id: &str, trace: Option<serde_json::Value>) -> Entry {
    Entry::Finish { id: id.to_owned(), outcome: "ok".to_owned(), ms: 1, session_id: None, trace }
}

#[test]
fn the_newest_come_first_and_only_runs_with_a_trace_and_their_words() {
    let entries = vec![line("a"), line("b"), line("c"), finish("a", Some(json!({}))), finish("b", None), finish("gone", Some(json!({}))), finish("c", Some(json!({})))];
    let ids: Vec<String> = recent(entries, RECENT).into_iter().map(|r| r.id).collect();
    assert_eq!(ids, ["c", "a"]);
}

#[test]
fn it_keeps_at_most_what_is_asked_and_a_prompt_once() {
    let mut entries: Vec<Entry> = (0..20).map(|n| line(&n.to_string())).collect();
    entries.extend((0..20).map(|n| finish(&n.to_string(), Some(json!({})))));
    entries.push(finish("19", Some(json!({ "ok": false }))));
    let runs = recent(entries, RECENT);
    assert_eq!(runs.len(), RECENT);
    assert_eq!((runs[0].id.as_str(), &runs[0].trace["ok"]), ("19", &json!(false)), "the later finish stands");
    assert_eq!(runs[1].id, "18");
}

#[test]
fn a_tool_is_its_name_only_and_the_offered_list_is_left_out() {
    let trace = json!({ "init": { "tools": ["Read"] }, "tools": [{ "name": "Read", "summary": "/a/private/path", "ms": 2 }], "route": { "driver": "claude" } });
    let run = recent(vec![line("a"), finish("a", Some(trace))], RECENT).remove(0);
    assert_eq!(run.trace, json!({ "tools": [{ "name": "Read" }], "route": { "driver": "claude" } }));
    assert_eq!(serde_json::to_value(&run).unwrap()["raw"], "words of a");
}
