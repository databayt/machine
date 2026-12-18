use serde_json::json;
use tokio::sync::watch;

use super::{
    tools,
    compact::{cut_point, render},
    events::to_driver,
    model::{Block, Message, ResultBlock, Role, Usage},
    run::RunEvent,
    session::{Session, valid_id},
    tool::ToolCtx,
};
use crate::driver::Event;

fn msgs(n_turns: usize) -> Vec<Message> {
    let mut v = vec![Message::user_text("go")];
    for i in 0..n_turns {
        v.push(Message::assistant(vec![Block::ToolUse { id: format!("t{i}"), name: "read".into(), input: json!({"path": "a"}) }]));
        v.push(Message { role: Role::User, content: vec![Block::ToolResult { tool_use_id: format!("t{i}"), content: vec![ResultBlock::Text { text: "x".into() }], is_error: false }] });
    }
    v
}

#[test]
fn cut_point_keeps_the_last_turns_and_never_splits_a_pair() {
    let m = msgs(5);
    let cut = cut_point(&m, 2).unwrap();
    assert_eq!(cut, 7);
    assert_eq!(m[cut].role, Role::Assistant);
    assert_eq!(m[cut - 1].role, Role::User, "the folded prefix ends on a user message");
    assert_eq!(cut_point(&msgs(3), 4), None, "fewer turns than the ones kept: nothing to fold");
    assert!(render(&m[..cut]).contains("[assistant called read]"));
}

#[test]
fn the_session_file_replays_messages_and_a_compaction_and_survives_a_cut_line() {
    let dir = tempfile::tempdir().unwrap();
    let s = Session::open(dir.path(), "abc-1").unwrap();
    s.append(&Message::user_text("one")).unwrap();
    s.append(&Message::assistant(vec![Block::Text { text: "two".into() }])).unwrap();
    assert_eq!(s.load().unwrap().len(), 2);
    s.compacted(&[Message::user_text("summary")]).unwrap();
    s.append(&Message::user_text("three")).unwrap();
    std::fs::OpenOptions::new().append(true).open(dir.path().join("abc-1.jsonl")).and_then(|mut f| std::io::Write::write_all(&mut f, b"{\"t\":\"msg\",\"m\":{\"ro")).unwrap();
    let back = s.load().unwrap();
    assert_eq!(back.iter().map(Message::text).collect::<Vec<_>>(), ["summary", "three"]);
    assert!(Session::open(dir.path(), "../x").is_err() && !valid_id("a/b") && valid_id("a_b-9"));
    assert_eq!(Session::open(dir.path(), "nothing-yet").unwrap().load().unwrap(), Vec::<Message>::new());
}

#[test]
fn run_events_map_onto_driver_events() {
    let init = to_driver(&RunEvent::Init { model: "code".into(), tools: vec!["read".into()], mcp: vec![] });
    assert_eq!(init, [Event::Init { model: Some("code".into()), tools: vec!["read".into()], mcp: vec![] }]);
    assert_eq!(to_driver(&RunEvent::Text("hi".into())), [Event::Text { text: "hi".into() }]);
    let tool = to_driver(&RunEvent::ToolStart { id: "1".into(), name: "read".into(), input: json!({"path": "src/a.rs"}) });
    assert_eq!(tool, [Event::Tool { id: Some("1".into()), parent: None, name: "read".into(), summary: Some("src/a.rs".into()), line: None }]);
    let u = to_driver(&RunEvent::Usage(Usage { input_tokens: 10, output_tokens: 3, cache_read_tokens: 5, cache_write_tokens: 0 }));
    assert_eq!(u, [Event::Usage { input_tokens: Some(15), output_tokens: Some(3), cost_usd: None, turns: None, ms: None, context_pct: None }]);
    assert_eq!(to_driver(&RunEvent::Thinking("x".into())), Vec::<Event>::new());
}

fn ctx(dir: &std::path::Path) -> ToolCtx {
    ToolCtx::new(dir.to_path_buf(), watch::channel(false).1)
}

fn out_text(o: &super::tool::ToolOutput) -> String {
    o.content.iter().map(|c| if let ResultBlock::Text { text } = c { text.clone() } else { String::new() }).collect()
}

#[tokio::test]
async fn read_numbers_lines_and_slices_and_list_marks_folders() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("f.txt"), "a\nb\nc\nd\n").unwrap();
    std::fs::create_dir(dir.path().join("sub")).unwrap();
    let reg = tools::registry(None);
    let (read, list) = (reg.get("read").unwrap(), reg.get("list").unwrap());
    let c = ctx(dir.path());
    assert_eq!(out_text(&read.run(&c, json!({"file_path": "f.txt"})).await), "     1\ta\n     2\tb\n     3\tc\n     4\td\n");
    let slice = out_text(&read.run(&c, json!({"file_path": "f.txt", "offset": 2, "limit": 2})).await);
    assert!(slice.starts_with("     2\tb\n     3\tc\n") && slice.contains("showing lines 2-3 of 4"), "{slice}");
    assert!(read.run(&c, json!({"file_path": "missing"})).await.is_error);
    assert!(read.run(&c, json!({})).await.is_error);
    assert_eq!(out_text(&list.run(&c, json!({})).await), "f.txt\nsub/");
    assert!(read.read_only() && list.read_only());
}
