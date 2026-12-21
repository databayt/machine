use serde_json::json;

use super::*;

fn recorded() -> Vec<Event> {
    include_str!("fixtures/claude-tools.jsonl").lines().filter_map(|l| serde_json::from_str(l).ok()).flat_map(|v| events(&v)).collect()
}

fn result_of<'a>(all: &'a [Event], tool: &str, arg: &str) -> (&'a bool, &'a str, u32, bool) {
    let id = all
        .iter()
        .find_map(|e| match e {
            Event::Tool { id: Some(id), name, summary, .. } if name == tool && summary.as_deref().unwrap_or_default().contains(arg) => Some(id),
            _ => None,
        })
        .unwrap_or_else(|| panic!("no {tool}({arg})"));
    all.iter()
        .find_map(|e| match e {
            Event::ToolResult { id: r, ok, preview, lines, diff, .. } if r == id => Some((ok, preview.as_str(), *lines, *diff)),
            _ => None,
        })
        .unwrap_or_else(|| panic!("no result of {tool}({arg})"))
}

#[test]
fn a_recorded_run_pairs_every_call_with_its_result() {
    let all = recorded();
    assert_eq!(result_of(&all, "Skill", "hello"), (&true, "Launching skill: hello", 1, false));
    assert_eq!(result_of(&all, "Read", "a.txt"), (&true, "", 2, false), "a read says its length, not its text");
    assert_eq!(result_of(&all, "Edit", "a.txt"), (&true, "-alpha\n+beta", 2, true));
    assert_eq!(result_of(&all, "Bash", "seq 1 8"), (&true, "1\n2\n3\n4\n5\n6\n7\n8", 8, false));
    let (ok, text, ..) = result_of(&all, "Bash", "cat missing.txt");
    assert!(!ok && text.contains("No such file"), "{text}");
}

#[test]
fn a_sub_agents_step_names_its_parent_and_its_words_are_not_the_answer() {
    let all = recorded();
    let agent = all.iter().find_map(|e| match e {
        Event::Tool { id, name, .. } if name == "Agent" => id.clone(),
        _ => None,
    });
    assert!(all.iter().any(|e| matches!(e, Event::Tool { parent, name, .. } if name == "Bash" && parent.is_some() && *parent == agent)));
    let inner = json!({"type": "assistant", "parent_tool_use_id": "t9", "message": {"content": [{"type": "text", "text": "inner"}]}});
    assert!(events(&inner).is_empty());
    let piece = json!({"type": "stream_event", "parent_tool_use_id": "t9", "event": {"delta": {"type": "text_delta", "text": "inner"}}});
    assert!(events(&piece).is_empty());
}

#[test]
fn pieces_come_before_their_block() {
    let all = recorded();
    let piece = all.iter().position(|e| matches!(e, Event::Delta { .. })).unwrap();
    let block = all.iter().position(|e| matches!(e, Event::Text { .. })).unwrap();
    assert!(piece < block);
}

#[test]
fn a_secret_in_a_result_never_reaches_the_ui_even_at_the_cut() {
    let key = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789";
    for pad in [0, RESULT_MAX - 20, RESULT_MAX - 5] {
        let text = format!("{}\nANTHROPIC_API_KEY={key}\n", "a ".repeat(pad / 2));
        let line = json!({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t", "content": text}]}});
        let got = events(&line);
        let [Event::ToolResult { preview, .. }] = got.as_slice() else { panic!("{got:?}") };
        assert!(!preview.contains("sk-ant"), "leaked at {pad}");
        assert!(preview.len() <= RESULT_MAX);
    }
}

#[test]
fn a_form_fillers_value_is_not_shown() {
    let call = json!({"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "t", "name": "mcp__browser__browser_type", "input": {"value": "hunter2", "text": "hunter2"}}]}});
    assert!(matches!(events(&call).as_slice(), [Event::Tool { summary: None, .. }]));
}

#[test]
fn a_long_arabic_result_is_cut_on_a_character() {
    let (preview, lines) = head(&"سطر\n".repeat(5000));
    assert!(preview.len() <= RESULT_MAX && preview.starts_with("سطر"));
    assert_eq!(lines, 5000);
}

#[test]
fn the_context_is_the_last_request_against_the_talking_models_window() {
    let pct = |models: serde_json::Value| {
        let v = serde_json::json!({ "type": "result", "is_error": false, "usage": { "input_tokens": 4, "cache_read_input_tokens": 300_000,
            "iterations": [{ "input_tokens": 2, "cache_creation_input_tokens": 998, "cache_read_input_tokens": 98_000, "output_tokens": 1000 }] }, "modelUsage": models });
        crate::driver::parse_line(crate::driver::DriverKind::Claude, &v.to_string()).into_iter().find_map(|e| if let Event::Usage { context_pct, .. } = e { Some(context_pct) } else { None }).unwrap()
    };
    let model = |read: u64, window: u64| serde_json::json!({ "cacheReadInputTokens": read, "contextWindow": window });
    assert_eq!(pct(serde_json::json!({ "opus": model(300_000, 200_000) })), Some(50));
    assert_eq!(pct(serde_json::json!({ "haiku": model(10, 200_000), "opus": model(300_000, 1_000_000) })), Some(10), "a sub-agent's model is not it");
    assert_eq!(pct(serde_json::json!({ "a": model(400_000, 200_000), "b": model(300_000, 1_000_000) })), None, "either could be it");
    assert_eq!(pct(serde_json::Value::Null), None);
}

#[test]
fn a_failed_run_with_no_text_says_why_from_its_errors_or_its_name() {
    let end = |v: serde_json::Value| match super::events(&v).pop() {
        Some(Event::Done { result, .. }) => result,
        other => panic!("{other:?}"),
    };
    let base = |more: serde_json::Value| {
        let mut v = serde_json::json!({ "type": "result", "is_error": true, "session_id": "s" });
        v.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        v
    };
    assert_eq!(end(base(serde_json::json!({ "subtype": "error_during_execution", "errors": ["No conversation found", ""] }))).as_deref(), Some("No conversation found"));
    assert_eq!(end(base(serde_json::json!({ "subtype": "error_max_turns", "result": "" }))).as_deref(), Some("error max turns"));
    assert_eq!(end(base(serde_json::json!({ "subtype": "success", "result": "", "api_error_status": 529 }))).as_deref(), Some("API error 529"));
    assert_eq!(end(base(serde_json::json!({ "subtype": "success", "result": "limit reached" }))).as_deref(), Some("limit reached"));
}
