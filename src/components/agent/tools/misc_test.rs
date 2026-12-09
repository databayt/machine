//! `todo_write`, `task`, ask and the registry.

use std::sync::Arc;

use serde_json::{Value, json};
use tokio::sync::watch;

use super::{
    args::text_of,
    ask::Ask,
    base_registry, registry, task_env,
    todo::TodoWrite,
};
use crate::agent::{
    fake::{Fake, text_turn, tool_turn},
    model::{Block, Message},
    run::{AllowAll, Deps, RunConfig, run},
    tool::{Asker, Tool, ToolCtx},
    wire::BoxFut,
};

fn ctx(dir: &std::path::Path) -> ToolCtx {
    ToolCtx::new(dir.to_path_buf(), watch::channel(false).1)
}

async fn run_tool(t: &dyn Tool, c: &ToolCtx, input: Value) -> (String, bool) {
    let o = t.run(c, input).await;
    (text_of(&o), o.is_error)
}

#[tokio::test]
async fn todo_write_stores_the_list_and_allows_one_in_progress() {
    let c = ctx(&std::env::temp_dir());
    let list = json!({"todos": [
        {"content": "Read the config", "status": "completed"},
        {"content": "Fix the parser", "status": "in_progress", "activeForm": "Fixing the parser"},
        {"content": "Run the tests", "status": "pending"}
    ]});
    let (out, err) = run_tool(&TodoWrite, &c, list).await;
    assert!(!err);
    assert_eq!(out, "Todo list (1/3 done):\n[x] Read the config\n[~] Fixing the parser\n[ ] Run the tests");
    assert_eq!(c.session.todos.lock().unwrap().len(), 3);
    let two = json!({"todos": [{"content": "a", "status": "in_progress"}, {"content": "b", "status": "in_progress"}]});
    let (msg, err) = run_tool(&TodoWrite, &c, two).await;
    assert!(err && msg.contains("2 items are in_progress"), "{msg}");
    assert_eq!(c.session.todos.lock().unwrap().len(), 3, "a refused list changes nothing");
    assert!(run_tool(&TodoWrite, &c, json!({"todos": [{"content": "a", "status": "doing"}]})).await.1);
    assert!(run_tool(&TodoWrite, &c, json!({"todos": [{"content": " ", "status": "pending"}]})).await.1);
    assert!(run_tool(&TodoWrite, &c, json!({})).await.1);
    assert_eq!(run_tool(&TodoWrite, &c, json!({"todos": []})).await.0, "Todo list cleared.");
    assert!(!TodoWrite.read_only());
}

struct Yes;

impl Asker for Yes {
    fn ask<'a>(&'a self, question: &'a str, options: &'a [String]) -> BoxFut<'a, Result<String, String>> {
        Box::pin(async move { Ok(format!("{question} -> {}", options.first().cloned().unwrap_or_default())) })
    }
}

#[tokio::test]
async fn ask_without_a_person_is_an_error_and_with_one_returns_the_answer() {
    let mut c = ctx(&std::env::temp_dir());
    let (msg, err) = run_tool(&Ask, &c, json!({"question": "Which?"})).await;
    assert!(err && msg == "no one to ask in headless mode");
    c.asker = Arc::new(Yes);
    assert_eq!(run_tool(&Ask, &c, json!({"question": "Which?", "options": ["red", "blue"]})).await, ("Which? -> red".to_owned(), false));
    assert!(run_tool(&Ask, &c, json!({})).await.1);
    assert!(!Ask.read_only());
}

#[test]
fn the_registry_has_every_tool_with_the_right_read_only_flags() {
    let wire = Arc::new(Fake::new(vec![]));
    let full = registry(Some(task_env(wire, Arc::new(AllowAll), "m".into(), 1000, 100)));
    let want = ["ask", "bash", "bash_output", "edit", "glob", "grep", "kill_shell", "list", "read", "task", "todo_write", "web_fetch", "write"];
    assert_eq!(full.names(), want);
    let ro: Vec<String> = full.names().into_iter().filter(|n| full.get(n).unwrap().read_only()).collect();
    assert_eq!(ro, ["bash_output", "glob", "grep", "list", "read", "web_fetch"]);
    assert!(base_registry().get("task").is_none() && registry(None).get("task").is_none());
    for spec in full.specs() {
        assert_eq!(spec.schema["type"], "object", "{}", spec.name);
        assert_ne!(spec.description, "");
    }
}

#[tokio::test]
async fn task_runs_a_sub_agent_on_the_same_wire_and_returns_its_last_words() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("note.txt"), "secret42\n").unwrap();
    let wire = Arc::new(Fake::new(vec![
        // parent asks for a sub-agent
        tool_turn(&[("t1", "task", json!({"description": "peek", "prompt": "read note.txt and tell me what it says", "tools": ["read"]}))], 10),
        // the sub-agent reads the file ...
        tool_turn(&[("s1", "read", json!({"file_path": "note.txt"}))], 10),
        // ... and answers
        text_turn("The note says secret42.", 10),
        // the parent finishes
        text_turn("Done: secret42.", 10),
    ]));
    let deps = Deps { wire: wire.clone(), tools: registry(Some(task_env(wire.clone(), Arc::new(AllowAll), "m".into(), 128_000, 1000))), gate: Arc::new(AllowAll) };
    let cfg = RunConfig { model: "m".into(), cwd: dir.path().to_path_buf(), ..RunConfig::default() };
    let (tx, _rx) = tokio::sync::mpsc::unbounded_channel();
    let out = run(&deps, &cfg, vec![Message::user_text("go")], tx, watch::channel(false).1).await;
    assert_eq!(out.turns, 2, "the parent used two turns; the helper's turns are its own");
    let result = out.messages.iter().flat_map(|m| &m.content).find_map(|b| match b {
        Block::ToolResult { tool_use_id, content, is_error } if tool_use_id == "t1" => Some((content.clone(), *is_error)),
        _ => None,
    });
    let (content, is_error) = result.unwrap();
    assert!(!is_error);
    assert!(format!("{content:?}").contains("The note says secret42."));
    // the helper's own request: a fresh conversation, only the tools it was given, no `task`
    let reqs = wire.requests.lock().unwrap();
    assert_eq!(reqs.len(), 4);
    let sub = &reqs[1];
    assert_eq!(sub.messages.len(), 1);
    assert_eq!(sub.messages[0].text(), "read note.txt and tell me what it says");
    assert_eq!(sub.tools.iter().map(|t| t.name.as_str()).collect::<Vec<_>>(), ["read"]);
    assert!(reqs[0].tools.iter().any(|t| t.name == "task"));
}

#[tokio::test]
async fn task_has_no_task_inside_and_rejects_unknown_tools_and_reports_a_stalled_helper() {
    let dir = tempfile::tempdir().unwrap();
    let c = ctx(dir.path());
    let wire = Arc::new(Fake::new(vec![]));
    let reg = registry(Some(task_env(wire.clone(), Arc::new(AllowAll), "m".into(), 1000, 100)));
    let task = reg.get("task").unwrap();
    let (msg, err) = run_tool(task.as_ref(), &c, json!({"description": "x", "prompt": "y", "tools": ["task"]})).await;
    assert!(err && msg.contains("not a tool a sub-agent can use"), "{msg}");
    // an exhausted script makes the helper's wire fail: the error comes back as a failed result, not a panic
    let (msg, err) = run_tool(task.as_ref(), &c, json!({"description": "x", "prompt": "y"})).await;
    assert!(err && msg.starts_with("The helper failed"), "{msg}");
    assert!(run_tool(task.as_ref(), &c, json!({"description": "x"})).await.1);
    assert!(!task.read_only());
}
