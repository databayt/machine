//! Hook scripts run under `sh`, so these are Unix tests.
#![cfg(unix)]

use std::{path::PathBuf, sync::{Arc, Mutex}, time::{Duration, Instant}};

use serde_json::{Value, json};
use tokio::sync::{mpsc, watch};

use super::{
    approver::{Answer, Approver, Ask},
    gate::PolicyGate,
    hooks::{HookCtx, Hooks, HooksCfg, Perm, Pre, claude_name},
    permissions::{Mode, Permissions, Rules, Rule},
};
use crate::agent::{
    fake::{Fake, text_turn, tool_turn},
    model::{Block, Message, ResultBlock},
    run::{Deps, Gate, RunConfig, Stop, Verdict, run},
    tool::{Registry, Tool, ToolCtx, ToolOutput},
    wire::BoxFut,
};

fn dir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("kun-hooks-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn hooks(cwd: &std::path::Path, cfg: &Value) -> Hooks {
    let mut c = HooksCfg::default();
    c.merge(cfg);
    Hooks::new(c, HookCtx { session_id: "s1".into(), transcript_path: "/t/s1.jsonl".into(), cwd: cwd.to_path_buf(), shell: "/bin/sh".into(), env: Vec::new() })
}

fn one(event: &str, matcher: &str, command: &str) -> Value {
    json!({event: [{"matcher": matcher, "hooks": [{"type": "command", "command": command}]}]})
}

#[test]
fn names_go_back_to_claudes_spelling() {
    assert_eq!(claude_name("bash"), "Bash");
    assert_eq!(claude_name("web_fetch"), "WebFetch");
    assert_eq!(claude_name("mcp__a__b"), "mcp__a__b");
    assert_eq!(claude_name("bash_output"), "BashOutput");
}

#[tokio::test]
async fn exit_two_blocks_with_stderr() {
    let cwd = dir("exit2");
    let h = hooks(&cwd, &one("PreToolUse", "Bash", "echo 'no commits today' >&2; exit 2"));
    assert_eq!(h.pre_tool("bash", &json!({"command": "ls"})).await, Pre::Block("no commits today".into()));
}

#[tokio::test]
async fn other_exit_codes_and_silence_continue() {
    let cwd = dir("exit1");
    let h = hooks(&cwd, &one("PreToolUse", "Bash", "echo oops >&2; exit 1"));
    assert_eq!(h.pre_tool("bash", &json!({})).await, Pre::Proceed(None));
    let h = hooks(&cwd, &one("PreToolUse", "Bash", "true"));
    assert_eq!(h.pre_tool("bash", &json!({})).await, Pre::Proceed(None));
    let h = hooks(&cwd, &one("PreToolUse", "Bash", "exit 127"));
    assert_eq!(h.pre_tool("bash", &json!({})).await, Pre::Proceed(None), "a missing command is logged, not fatal");
}

#[tokio::test]
async fn json_decisions_are_honoured() {
    let cwd = dir("json");
    let say = |j: &str| hooks(&cwd, &one("PreToolUse", ".*", &format!("echo '{j}'")));
    let deny = say(r#"{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"no way"}}"#);
    assert_eq!(deny.pre_tool("edit", &json!({})).await, Pre::Block("no way".into()));
    let block = say(r#"{"decision":"block","reason":"stop it"}"#);
    assert_eq!(block.pre_tool("edit", &json!({})).await, Pre::Block("stop it".into()));
    let allow = say(r#"{"hookSpecificOutput":{"permissionDecision":"allow"}}"#);
    assert_eq!(allow.pre_tool("edit", &json!({})).await, Pre::Proceed(Some(Perm::Allow)));
    let ask = say(r#"{"hookSpecificOutput":{"permissionDecision":"ask"}}"#);
    assert_eq!(ask.pre_tool("edit", &json!({})).await, Pre::Proceed(Some(Perm::Ask)));
    let halt = say(r#"{"continue":false,"stopReason":"enough"}"#);
    assert_eq!(halt.pre_tool("edit", &json!({})).await, Pre::Block("enough".into()));
}

#[tokio::test]
async fn matchers_are_anchored_regexes_on_claudes_names() {
    let cwd = dir("match");
    let h = hooks(&cwd, &one("PreToolUse", "Edit|Write", "exit 2"));
    assert!(matches!(h.pre_tool("edit", &json!({})).await, Pre::Block(_)));
    assert!(matches!(h.pre_tool("write", &json!({})).await, Pre::Block(_)));
    assert_eq!(h.pre_tool("bash", &json!({})).await, Pre::Proceed(None));
    assert_eq!(h.pre_tool("multi_edit", &json!({})).await, Pre::Proceed(None), "anchored: Edit is not MultiEdit");
    let mcp = hooks(&cwd, &one("PreToolUse", "mcp__files__.*", "exit 2"));
    assert!(matches!(mcp.pre_tool("mcp__files__read", &json!({})).await, Pre::Block(_)));
    assert_eq!(mcp.pre_tool("mcp__other__read", &json!({})).await, Pre::Proceed(None));
    for m in ["", "*"] {
        assert!(matches!(hooks(&cwd, &one("PreToolUse", m, "exit 2")).pre_tool("grep", &json!({})).await, Pre::Block(_)), "matcher {m:?} fits all");
    }
    let bad = hooks(&cwd, &one("PreToolUse", "(", "exit 2"));
    assert_eq!(bad.pre_tool("bash", &json!({})).await, Pre::Proceed(None), "a broken regex falls back to the plain name");
}

#[tokio::test]
async fn the_hook_gets_claudes_json_on_stdin_and_env() {
    let cwd = dir("stdin");
    let h = hooks(&cwd, &one("PreToolUse", "Read", "cat > in.json; printf %s \"$CLAUDE_PROJECT_DIR\" > env.txt"));
    h.pre_tool("read", &json!({"path": "a.txt"})).await;
    let seen: Value = serde_json::from_str(&std::fs::read_to_string(cwd.join("in.json")).unwrap()).unwrap();
    assert_eq!(seen["tool_name"], "Read");
    assert_eq!(seen["hook_event_name"], "PreToolUse");
    assert_eq!(seen["session_id"], "s1");
    assert_eq!(seen["transcript_path"], "/t/s1.jsonl");
    assert_eq!(seen["cwd"], cwd.to_str().unwrap());
    assert_eq!(seen["tool_input"]["path"], "a.txt");
    assert_eq!(seen["tool_input"]["file_path"], "a.txt", "scripts written for Claude read file_path");
    assert_eq!(std::fs::read_to_string(cwd.join("env.txt")).unwrap(), cwd.to_str().unwrap());
}

#[tokio::test]
async fn a_slow_hook_times_out_and_the_run_goes_on() {
    let cwd = dir("slow");
    let cfg = json!({"PreToolUse": [{"hooks": [{"type": "command", "command": "sleep 5", "timeout": 0.3}]}]});
    let started = Instant::now();
    assert_eq!(hooks(&cwd, &cfg).pre_tool("bash", &json!({})).await, Pre::Proceed(None));
    assert!(started.elapsed() < Duration::from_secs(3));
}

#[tokio::test]
async fn other_events() {
    let cwd = dir("events");
    let post = hooks(&cwd, &one("PostToolUse", "Bash", "cat > post.json; echo 'lint failed' >&2; exit 2"));
    let out = post.post_tool("bash", &json!({"command": "x"}), &ToolOutput::text("done")).await;
    assert_eq!(out.as_deref(), Some("[hook] lint failed"));
    let seen: Value = serde_json::from_str(&std::fs::read_to_string(cwd.join("post.json")).unwrap()).unwrap();
    assert_eq!(seen["tool_response"]["content"], "done");
    assert_eq!(seen["tool_response"]["is_error"], false);
    let none = hooks(&cwd, &one("PostToolUse", "Bash", "true"));
    assert_eq!(none.post_tool("bash", &json!({}), &ToolOutput::text("x")).await, None);

    let prompt = hooks(&cwd, &json!({"UserPromptSubmit": [{"hooks": [{"type": "command", "command": "cat > p.json; echo 'today is Friday'"}]}]}));
    assert_eq!(prompt.user_prompt("hello").await, Ok(Some("today is Friday".into())));
    assert_eq!(serde_json::from_str::<Value>(&std::fs::read_to_string(cwd.join("p.json")).unwrap()).unwrap()["prompt"], "hello");
    let blocked = hooks(&cwd, &one("UserPromptSubmit", "", "echo 'secrets in the prompt' >&2; exit 2"));
    assert_eq!(blocked.user_prompt("x").await, Err("secrets in the prompt".into()));

    let start = hooks(&cwd, &one("SessionStart", "", "echo 'branch: main'"));
    assert_eq!(start.session_start().await.as_deref(), Some("branch: main"));
    let stop = hooks(&cwd, &one("Stop", "", "echo 'tests not run' >&2; exit 2"));
    assert_eq!(stop.stop().await.as_deref(), Some("tests not run"));
    assert!(hooks(&cwd, &json!({})).is_empty());
}

#[tokio::test]
async fn non_command_hooks_and_junk_are_ignored() {
    let cwd = dir("junk");
    let cfg = json!({"PreToolUse": [{"hooks": [{"type": "prompt", "prompt": "x"}, {"type": "command"}, {"command": ""}]}, "nonsense"], "Other": 3});
    assert!(hooks(&cwd, &cfg).is_empty());
}

struct Never;

impl Approver for Never {
    fn decide(&self, ask: Ask) -> BoxFut<'_, Answer> {
        Box::pin(async move { Err(format!("declined: {}", ask.tool)) })
    }
}

struct Yes;

impl Approver for Yes {
    fn decide(&self, _ask: Ask) -> BoxFut<'_, Answer> {
        Box::pin(async { Ok(()) })
    }
}

fn gate(cwd: &std::path::Path, mode: Mode, rules: Rules, cfg: &Value, approver: Arc<dyn Approver>) -> PolicyGate {
    PolicyGate::new(Permissions::new(mode, rules, cwd.to_path_buf(), None), hooks(cwd, cfg), approver)
}

fn deny_rule(r: &str) -> Rules {
    Rules { deny: vec![Rule::parse(r).unwrap()], ..Rules::default() }
}

#[tokio::test]
async fn hook_precedence() {
    let cwd = dir("prec");
    let allow = one("PreToolUse", "Bash", r#"echo '{"hookSpecificOutput":{"permissionDecision":"allow"}}'"#);
    // a hook allow lifts the ask of the mode...
    let g = gate(&cwd, Mode::Default, Rules::default(), &allow, Arc::new(Never));
    assert_eq!(g.check("bash", &json!({"command": "ls"})).await, Verdict::Allow);
    // ...but never a deny rule
    let g = gate(&cwd, Mode::Default, deny_rule("Bash(rm:*)"), &allow, Arc::new(Never));
    assert!(matches!(g.check("bash", &json!({"command": "rm x"})).await, Verdict::Deny(m) if m.contains("Bash(rm:*)")));
    // ...nor plan mode
    let g = gate(&cwd, Mode::Plan, Rules::default(), &allow, Arc::new(Yes));
    assert!(matches!(g.check("bash", &json!({"command": "ls"})).await, Verdict::Deny(m) if m.contains("plan mode")));
    // a hook block wins over everything, including auto mode
    let block = one("PreToolUse", "Bash", "echo 'blocked here' >&2; exit 2");
    let g = gate(&cwd, Mode::Auto, Rules::default(), &block, Arc::new(Yes));
    assert_eq!(g.check("bash", &json!({"command": "ls"})).await, Verdict::Deny("blocked here".into()));
    // a hook ask forces the approver even in auto mode
    let ask = one("PreToolUse", "Bash", r#"echo '{"hookSpecificOutput":{"permissionDecision":"ask"}}'"#);
    let g = gate(&cwd, Mode::Auto, Rules::default(), &ask, Arc::new(Never));
    assert_eq!(g.check("bash", &json!({})).await, Verdict::Deny("declined: bash".into()));
    let g = gate(&cwd, Mode::Auto, Rules::default(), &ask, Arc::new(Yes));
    assert_eq!(g.check("bash", &json!({})).await, Verdict::Allow);
}

struct Probe {
    name: &'static str,
    ro: bool,
    ran: Arc<Mutex<u32>>,
}

impl Tool for Probe {
    fn name(&self) -> &str {
        self.name
    }

    fn description(&self) -> &'static str {
        "probe"
    }

    fn schema(&self) -> Value {
        json!({"type": "object"})
    }

    fn read_only(&self) -> bool {
        self.ro
    }

    fn run<'a>(&'a self, _ctx: &'a ToolCtx, _input: Value) -> BoxFut<'a, ToolOutput> {
        Box::pin(async move {
            *self.ran.lock().unwrap() += 1;
            ToolOutput::text("ran")
        })
    }
}

/// The whole loop: a Bash call is blocked by a hook, so the tool never runs and the model reads the hook's words.
#[tokio::test]
async fn the_loop_returns_a_hooks_stderr_as_the_tool_result() {
    let cwd = dir("loop");
    let ran = Arc::new(Mutex::new(0));
    let mut tools = Registry::new();
    tools.add(Arc::new(Probe { name: "bash", ro: false, ran: Arc::clone(&ran) }));
    tools.add(Arc::new(Probe { name: "read", ro: true, ran: Arc::clone(&ran) }));
    let cfg = json!({
        "PreToolUse": [{"matcher": "Bash", "hooks": [{"type": "command", "command": "echo 'BLOCKED: no commit without an issue' >&2; exit 2"}]}],
        "PostToolUse": [{"matcher": "Read", "hooks": [{"type": "command", "command": "echo 'style: use tabs' >&2; exit 2"}]}]
    });
    let g = Arc::new(gate(&cwd, Mode::Auto, Rules::default(), &cfg, Arc::new(Never)));
    g.learn(&tools);
    let fake = Arc::new(Fake::new(vec![tool_turn(&[("a", "bash", json!({"command": "ls"})), ("b", "read", json!({"path": "x"}))], 10), text_turn("ok", 10)]));
    let deps = Deps { wire: fake, tools, gate: g };
    let (tx, _rx) = mpsc::unbounded_channel();
    let out = run(&deps, &RunConfig { model: "m".into(), cwd, ..RunConfig::default() }, vec![Message::user_text("go")], tx, watch::channel(false).1).await;
    assert_eq!(out.stop, Stop::Done);
    assert_eq!(*ran.lock().unwrap(), 1, "only the read ran");
    let Block::ToolResult { content, is_error, .. } = &out.messages[2].content[0] else { panic!("no result") };
    assert!(*is_error);
    assert_eq!(content, &vec![ResultBlock::Text { text: "Not allowed: BLOCKED: no commit without an issue".into() }]);
    let Block::ToolResult { content, is_error, .. } = &out.messages[2].content[1] else { panic!("no result") };
    assert!(!*is_error);
    assert_eq!(content, &vec![ResultBlock::Text { text: "ran".into() }, ResultBlock::Text { text: "[hook] style: use tabs".into() }], "the PostToolUse feedback rides along");
}
