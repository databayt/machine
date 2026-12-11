use std::{
    fs,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime},
};

use serde_json::{Value, json};

use super::{
    aware::note_in,
    config::NOTE_MAX,
    gate::Gate,
    scan::{self, Dirs},
    tools::{LIST, READ, SEND, WAIT},
    types::SendNotice,
};
use crate::{
    chat::carry_pure::tokens,
    computer::{ErrorCode, Response},
    door::bus::{Bus, RunGuard, RunRecord},
    driver::{DriverKind, PermissionMode},
    model::Brain,
};

struct Rig {
    _tmp: tempfile::TempDir,
    dirs: Dirs,
    gate: Arc<Gate>,
    guard: RunGuard,
    sent: Arc<Mutex<Vec<SendNotice>>>,
}

fn rig() -> Rig {
    let tmp = tempfile::tempdir().unwrap();
    let dirs = Dirs { machine: tmp.path().join("machine"), projects: tmp.path().join("projects/-w-machine") };
    fs::create_dir_all(&dirs.machine).unwrap();
    fs::create_dir_all(&dirs.projects).unwrap();
    let projects = tmp.path().join("projects");
    let dirs = Dirs { projects, ..dirs };
    let bus = Bus::default();
    let sent = Arc::new(Mutex::new(Vec::new()));
    let sink = Arc::clone(&sent);
    let gate = Gate::new(bus.clone(), dirs.clone(), move |n| sink.lock().unwrap().push(n), Duration::from_millis(10));
    let rec = RunRecord { job_id: "chat-1".into(), root_job: "chat-1".into(), private: false, mode: PermissionMode::Auto, driver: DriverKind::Claude, route: Brain::Claude, locked: None, cwd: "/w".into(), settings: None, depth: 0 };
    let guard = bus.register(rec).unwrap();
    Rig { _tmp: tmp, dirs, gate, guard, sent }
}

fn session(id: &str, title: &str, repo: &str, private: bool) -> Value {
    let mut s = json!({ "id": id, "title": title, "department": "tech", "repo": repo, "driver": "claude", "created_at": 1, "updated_at": 1 });
    if private {
        s["private"] = json!(true);
    }
    s
}

fn record(dirs: &Dirs, sessions: &[Value]) {
    fs::write(dirs.machine.join("sessions.json"), json!({ "sessions": sessions }).to_string()).unwrap();
}

/// A transcript: the person's first request, `turns` question/answer pairs of `pad` characters, and the edits.
fn transcript(dirs: &Dirs, id: &str, cwd: &str, first: &str, turns: usize, pad: usize, edits: &[&str]) {
    let mut out = vec![json!({ "type": "user", "cwd": cwd, "message": { "content": first } }).to_string()];
    for i in 0..turns {
        out.push(json!({ "type": "user", "message": { "content": format!("question {i} {}", "q".repeat(pad)) } }).to_string());
        out.push(json!({ "type": "assistant", "message": { "content": [{ "type": "text", "text": format!("answer {i} {}", "a".repeat(pad)) }] } }).to_string());
    }
    for (i, e) in edits.iter().enumerate() {
        out.push(json!({ "type": "assistant", "message": { "content": [{ "type": "tool_use", "id": format!("t{i}"), "name": "Edit", "input": { "file_path": e } }] } }).to_string());
    }
    fs::write(dirs.projects.join("-w-machine").join(format!("{id}.jsonl")), out.join("\n") + "\n").unwrap();
}

fn age(dirs: &Dirs, id: &str, secs: u64) {
    let file = fs::File::options().write(true).open(dirs.projects.join("-w-machine").join(format!("{id}.jsonl"))).unwrap();
    file.set_modified(SystemTime::now() - Duration::from_secs(secs)).unwrap();
}

fn body(r: &Response) -> String {
    match r.content.first() {
        Some(crate::computer::Content::Text { text }) => text.clone(),
        _ => String::new(),
    }
}

fn code(r: &Response) -> Option<ErrorCode> {
    r.error.as_ref().map(|e| e.code)
}

async fn call(r: &Rig, tool: &str, args: Value) -> Response {
    r.gate.call(r.guard.token(), tool, &args).await
}

#[tokio::test]
async fn an_unknown_token_is_refused_for_every_tool() {
    let r = rig();
    for tool in [LIST, READ, SEND, WAIT] {
        let out = r.gate.call("not-a-token", tool, &json!({ "id": "a", "text": "hi" })).await;
        assert!(!out.ok && code(&out) == Some(ErrorCode::UnknownCaller), "{tool}");
    }
    assert!(!format!("{:?}", call(&r, "left_click", json!({})).await).contains(r.guard.token()));
}

#[tokio::test]
async fn private_sessions_never_appear() {
    let r = rig();
    record(&r.dirs, &[session("pub", "public chat", "machine", false), session("priv", "crm chat", "machine", true)]);
    transcript(&r.dirs, "pub", "/w/machine", "hello public", 2, 10, &[]);
    transcript(&r.dirs, "priv", "/w/machine", "secret crm talk", 2, 10, &["/w/machine/x.rs"]);
    let list = body(&call(&r, LIST, json!({})).await);
    assert!(list.contains("public chat") && !list.contains("crm chat") && !list.contains("\"priv\"") && !list.contains("secret crm"), "{list}");
    let queried = body(&call(&r, LIST, json!({ "query": "crm" })).await);
    assert_eq!(queried, "[]");
    for (tool, args) in [(READ, json!({ "id": "priv" })), (SEND, json!({ "id": "priv", "text": "hi" })), (WAIT, json!({ "id": "priv", "timeout_s": 1 }))] {
        let out = call(&r, tool, args).await;
        assert!(!out.ok, "{tool}");
        assert_eq!(out.error.unwrap().message, "no such session", "{tool}: a private session looks like an unknown one");
    }
    assert!(r.sent.lock().unwrap().is_empty());
    // A damaged record fails closed: nothing is listed, nothing is read.
    fs::write(r.dirs.machine.join("sessions.json"), "{ not json").unwrap();
    assert_eq!(body(&call(&r, LIST, json!({})).await), "[]");
    assert!(!call(&r, READ, json!({ "id": "pub" })).await.ok);
    // A terminal transcript whose id Machine recorded as private is not offered as a terminal session either.
    record(&r.dirs, &[session("priv", "crm chat", "machine", true)]);
    assert!(!body(&call(&r, LIST, json!({})).await).contains("secret crm"));
}

#[tokio::test]
async fn the_read_budget_is_respected() {
    let r = rig();
    record(&r.dirs, &[session("big", "big chat", "machine", false)]);
    transcript(&r.dirs, "big", "/w/machine", "the first request", 400, 300, &[]);
    for asked in [json!({}), json!({ "budget_tokens": 600 }), json!({ "budget_tokens": 1_000_000 })] {
        let mut args = json!({ "id": "big" });
        args.as_object_mut().unwrap().extend(asked.as_object().unwrap().clone());
        let out = call(&r, READ, args).await;
        assert!(out.ok, "{out:?}");
        let text = body(&out);
        let limit = match asked["budget_tokens"].as_u64() {
            None => 8000,
            Some(n) => usize::try_from(n).unwrap().min(16_000),
        };
        assert!(tokens(&text) <= limit, "{} > {limit}", tokens(&text));
        assert!(text.contains("the first request") && !text.contains("\"type\""), "never raw JSON");
        assert!(text.contains("for reading only"));
    }
    let tiny = body(&call(&r, READ, json!({ "id": "big", "budget_tokens": 5 })).await);
    assert!(tokens(&tiny) <= 200, "a budget below the floor is raised to it, not exceeded");
}

#[tokio::test]
async fn send_is_refused_for_terminal_sessions_and_queued_for_chats() {
    let r = rig();
    record(&r.dirs, &[session("chat", "a chat", "machine", false)]);
    transcript(&r.dirs, "chat", "/w/machine", "hi", 1, 5, &[]);
    transcript(&r.dirs, "term", "/w/machine", "typed in a terminal", 1, 5, &[]);
    let refused = call(&r, SEND, json!({ "id": "term", "text": "hello" })).await;
    assert!(!refused.ok && refused.error.unwrap().message.contains("terminal"));
    assert!(r.sent.lock().unwrap().is_empty());
    let ok = call(&r, SEND, json!({ "id": "chat", "text": "  hello there  " })).await;
    assert_eq!(body(&ok), r#"{"queued":true}"#);
    assert_eq!(*r.sent.lock().unwrap(), vec![SendNotice { id: "chat".into(), text: "hello there".into() }]);
    for bad in [json!({ "id": "chat", "text": "" }), json!({ "id": "chat", "text": "x".repeat(4001) }), json!({ "id": "../chat", "text": "x" }), json!({ "id": "nope", "text": "x" })] {
        assert!(!call(&r, SEND, bad).await.ok);
    }
    assert_eq!(r.sent.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn wait_returns_when_the_session_stops_with_its_last_message() {
    let r = rig();
    transcript(&r.dirs, "idle", "/w/machine", "start", 2, 5, &[]);
    age(&r.dirs, "idle", 600);
    let out = call(&r, WAIT, json!({ "id": "idle", "timeout_s": 5 })).await;
    assert!(out.ok && body(&out).contains(r#""live":false"#) && body(&out).contains("answer 1"), "{}", body(&out));
    transcript(&r.dirs, "busy", "/w/machine", "start", 1, 5, &[]);
    let out = call(&r, WAIT, json!({ "id": "busy", "timeout_s": 1 })).await;
    assert!(body(&out).contains("timedOut"), "{}", body(&out));
}

#[test]
fn the_list_is_recent_capped_and_filtered() {
    let r = rig();
    for i in 0..60 {
        transcript(&r.dirs, &format!("s{i}"), "/w/machine", &format!("task {i}"), 0, 1, &[]);
    }
    transcript(&r.dirs, "old", "/w/machine", "ancient", 0, 1, &[]);
    age(&r.dirs, "old", 8 * 24 * 3600);
    let all = scan::list(&r.dirs, None, scan::now());
    assert_eq!(all.len(), 50);
    assert!(all.iter().all(|p| p.id != "old" && p.lane == "claude-cli" && p.repo.as_deref() == Some("machine")));
    let pick = all[7].title.to_uppercase();
    assert_eq!(scan::list(&r.dirs, Some(&pick), scan::now()).len(), 1);
    let json = serde_json::to_value(&all[0]).unwrap();
    assert!(json.get("updatedAt").is_some() && json.get("transcript").is_some());
}

#[test]
fn the_awareness_note_is_capped_and_leaves_out_the_asker() {
    let r = rig();
    let now = scan::now();
    assert_eq!(note_in(&r.dirs, "machine", None, now), None, "nobody else: no note");
    transcript(&r.dirs, "me", "/w/machine", "my own task", 1, 5, &["/w/machine/mine.rs"]);
    assert_eq!(note_in(&r.dirs, "machine", Some("me"), now), None, "the asker is not its own neighbour");
    let long = format!("/w/machine/{}/deep.rs", "d".repeat(80));
    transcript(&r.dirs, "a", "/w/machine", "fix the composer menu", 1, 5, &["/w/machine/src/a.rs", "/w/machine/src/b.rs", "/w/machine/src/c.rs", &long]);
    let note = note_in(&r.dirs, "machine", Some("me"), now).unwrap();
    assert!(note.starts_with("Other live sessions in machine: fix the composer menu (claude-cli, active 0 min ago, last touched: "), "{note}");
    assert!(!note.contains("my own task") && !note.contains("mine.rs"));
    assert_eq!(note.matches(".rs").count(), 3, "three paths at most: {note}");
    assert!(note.contains("deep.rs") && !note.contains("a.rs"), "the newest three: {note}");
    // The same repo is the only repo; the same session seen from elsewhere is a neighbour.
    assert!(note_in(&r.dirs, "kun", Some("me"), now).is_none());
    assert!(note_in(&r.dirs, "machine", None, now).unwrap().contains("my own task"));
    for i in 0..6 {
        transcript(&r.dirs, &format!("n{i}"), "/w/machine", &format!("neighbour {i} {}", "t".repeat(100)), 1, 5, &[&long, &format!("/w/machine/{}", "p".repeat(200))]);
    }
    let note = note_in(&r.dirs, "machine", Some("me"), now).unwrap();
    assert!(note.chars().count() <= NOTE_MAX && !note.contains('\n'), "{} chars", note.chars().count());
    // A stale session is not live, so it is not named.
    for id in ["a", "me"] {
        age(&r.dirs, id, 3600);
    }
    assert!(!note_in(&r.dirs, "machine", None, now).unwrap().contains("composer"));
}
