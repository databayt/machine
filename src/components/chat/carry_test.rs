use super::*;
use crate::chat::carry_pure::{self as pure, Item, tokens};

fn user(t: &str) -> String {
    serde_json::json!({"type":"user","message":{"role":"user","content":t}}).to_string()
}

fn said(t: &str) -> String {
    serde_json::json!({"type":"assistant","message":{"content":[{"type":"thinking","thinking":"SECRET REASONING"},{"type":"text","text":t}]}}).to_string()
}

fn bash(id: &str, cmd: &str) -> String {
    serde_json::json!({"type":"assistant","message":{"content":[{"type":"tool_use","id":id,"name":"Bash","input":{"command":cmd,"description":"RAW INPUT"}}]}}).to_string()
}

fn result(id: &str, out: &str, error: bool) -> String {
    serde_json::json!({"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":id,"content":out,"is_error":error}]}}).to_string()
}

fn transcript(lines: &[String]) -> String {
    lines.join("\n")
}

#[test]
fn the_first_request_is_kept_verbatim_however_long_the_chat() {
    let mut lines = vec![user("Build the invoice page, exactly like the mockup.")];
    for i in 0..400 {
        lines.push(said(&format!("step {i} {}", "word ".repeat(40))));
        lines.push(user(&format!("next {i} {}", "ask ".repeat(40))));
    }
    let out = pure::handoff(&pure::parse(&transcript(&lines)), "/t/x.jsonl", 2_000);
    assert!(out.contains("Original request (verbatim):\nBuild the invoice page, exactly like the mockup."));
}

#[test]
fn the_budget_is_respected() {
    let mut lines = vec![user("first")];
    for i in 0..600 {
        lines.push(said(&format!("answer {i} {}", "lorem ".repeat(60))));
        lines.push(user(&format!("question {i} {}", "ipsum ".repeat(60))));
    }
    let items = pure::parse(&transcript(&lines));
    for budget in [500, 2_000, 16_000] {
        let out = pure::handoff(&items, "/t/x.jsonl", budget);
        assert!(tokens(&out) <= budget, "{} > {budget}", tokens(&out));
        assert!(out.len() <= pure::MAX_BYTES);
    }
}

#[test]
fn non_ascii_text_counts_a_token_a_byte() {
    assert_eq!(tokens("abcd"), 1);
    assert_eq!(tokens("abcde"), 2);
    assert_eq!(tokens("سلام"), "سلام".len());
    let mut lines = vec![user("ابدأ")];
    for i in 0..300 {
        lines.push(said(&format!("{i} {}", "مرحبا ".repeat(50))));
    }
    let out = pure::handoff(&pure::parse(&transcript(&lines)), "/t/x.jsonl", 3_000);
    assert!(tokens(&out) <= 3_000);
}

#[test]
fn the_newest_turns_win_over_older_ones() {
    let mut lines = vec![user("original")];
    for i in 0..200 {
        lines.push(said(&format!("OLD-{i:03} {}", "filler ".repeat(30))));
    }
    lines.push(said("NEWEST-TURN here"));
    let out = pure::handoff(&pure::parse(&transcript(&lines)), "/t/x.jsonl", 1_500);
    assert!(out.contains("NEWEST-TURN"));
    assert!(!out.contains("OLD-000"));
    assert!(out.contains("earlier items left out"));
    // Chronological inside the kept slice: a later OLD turn comes before the newest one.
    let kept_old = out.find("OLD-19").expect("a recent old turn fits");
    assert!(kept_old < out.find("NEWEST-TURN").unwrap());
}

#[test]
fn reasoning_tool_json_and_attachments_are_dropped() {
    let image = serde_json::json!({"type":"user","message":{"content":[{"type":"image","source":{"data":"BASE64DATA"}}]}}).to_string();
    let wrapper = user("<command-name>/clear</command-name>");
    let meta = serde_json::json!({"type":"user","isMeta":true,"message":{"content":"HOOK OUTPUT"}}).to_string();
    let lines = [user("do it"), said("done"), bash("t1", "ls -la"), result("t1", "a\nb", false), image, wrapper, meta];
    let out = pure::handoff(&pure::parse(&transcript(&lines)), "/t/x.jsonl", 4_000);
    for noise in ["SECRET REASONING", "RAW INPUT", "BASE64DATA", "tool_use", "tool_result", "command-name", "HOOK OUTPUT", "\"input\""] {
        assert!(!out.contains(noise), "{noise} leaked");
    }
    assert!(out.contains("Assistant: done"));
}

#[test]
fn a_command_keeps_its_status_and_the_ends_of_its_output() {
    let long: String = (1..=50).fold(String::new(), |mut s, i| { use std::fmt::Write as _; let _ = writeln!(s, "line {i}"); s });
    let lines = [user("run it"), bash("t1", "pnpm test"), result("t1", &long, true), bash("t2", "ls"), result("t2", "one\ntwo", false)];
    let items = pure::parse(&transcript(&lines));
    let out = pure::handoff(&items, "/t/x.jsonl", 4_000);
    assert!(out.contains("`pnpm test` failed"));
    assert!(out.contains("line 1") && out.contains("line 3") && out.contains("line 50"));
    assert!(!out.contains("line 20"));
    assert!(out.contains("44 lines omitted"));
    assert!(out.contains("`ls` ok\n  one\n  two"));
}

#[test]
fn only_commands_and_edits_survive_from_tool_use() {
    let read = serde_json::json!({"type":"assistant","message":{"content":[{"type":"tool_use","id":"r1","name":"Read","input":{"file_path":"/a/big.rs"}}]}}).to_string();
    let edit = serde_json::json!({"type":"assistant","message":{"content":[{"type":"tool_use","id":"e1","name":"Edit","input":{"file_path":"/a/page.tsx","old_string":"OLD","new_string":"NEW"}}]}}).to_string();
    let lines = [user("go"), read, result("r1", "FILE CONTENTS", false), edit];
    let items = pure::parse(&transcript(&lines));
    assert_eq!(items, vec![Item::User("go".into()), Item::Changed("/a/page.tsx".into())]);
}

#[test]
fn the_path_line_always_ends_the_handoff() {
    let items = pure::parse(&transcript(&[user("hi")]));
    for budget in [60, 600, 16_000] {
        let out = pure::handoff(&items, "/home/x/.claude/projects/p/abc.jsonl", budget);
        assert!(out.ends_with("Earlier history omitted; full transcript: /home/x/.claude/projects/p/abc.jsonl"));
        assert!(out.starts_with("You are continuing a conversation started on Claude Code, which hit its usage limit."));
    }
}

#[test]
fn a_huge_first_request_is_cut_but_the_rest_still_fits() {
    let lines = [user(&"x ".repeat(30_000)), said("kept answer")];
    let out = pure::handoff(&pure::parse(&transcript(&lines)), "/t/x.jsonl", 2_000);
    assert!(out.contains("Original request (verbatim):\nx x x"));
    assert!(out.contains("[…cut]"));
    assert!(out.contains("kept answer"));
    assert!(tokens(&out) <= 2_000);
}

#[test]
fn lanes_map_and_the_rest_are_rejected() {
    assert_eq!(lane_kind("a"), Some(DriverKind::Agy));
    assert_eq!(lane_kind("o"), Some(DriverKind::Opencode));
    assert_eq!(lane_kind("f"), Some(DriverKind::Free));
    for bad in ["", "c", "claude", "A", "af", "web", "../x"] {
        assert_eq!(lane_kind(bad), None, "{bad}");
    }
}

#[tokio::test]
async fn an_unknown_lane_or_a_bad_session_is_rejected_before_anything_runs() {
    let e = chat_carry("abc".into(), "claude".into()).await.unwrap_err();
    assert!(e.to_string().contains("a, o or f"), "{e}");
    let e = chat_carry("../etc/passwd".into(), "a".into()).await.unwrap_err();
    assert!(e.to_string().contains("not valid"), "{e}");
}

#[test]
fn the_transcript_is_found_in_any_project_folder_and_only_by_a_safe_id() {
    let dir = tempfile::tempdir().unwrap();
    let proj = dir.path().join("-Users-x-repo");
    std::fs::create_dir_all(&proj).unwrap();
    std::fs::write(proj.join("sess-1.jsonl"), user("hello")).unwrap();
    assert_eq!(find_transcript(dir.path(), "sess-1"), Some(proj.join("sess-1.jsonl")));
    assert_eq!(find_transcript(dir.path(), "nope"), None);
    assert_eq!(find_transcript(dir.path(), "../sess-1"), None);
    let text = handoff_for(&proj.join("sess-1.jsonl"), 16_000).unwrap();
    assert!(text.contains("hello") && text.contains("sess-1.jsonl"));
    std::fs::write(proj.join("empty.jsonl"), "").unwrap();
    assert!(handoff_for(&proj.join("empty.jsonl"), 16_000).is_err());
}

#[test]
fn the_runs_events_are_read_for_the_session_and_errors() {
    let mut seen = Seen::default();
    note(&mut seen, &InvokeResponseBody::Json(r#"{"kind":"started","session":"s-9"}"#.into()));
    assert_eq!(seen.session.as_deref(), Some("s-9"));
    note(&mut seen, &InvokeResponseBody::Json(r#"{"kind":"error","message":"boom"}"#.into()));
    assert_eq!(seen.error.as_deref(), Some("boom"));
}
