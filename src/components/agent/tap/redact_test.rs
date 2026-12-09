use serde_json::json;

use super::redact::Redactor;

fn r() -> Redactor {
    Redactor::new(&[("/scratch/run".into(), "<CWD>".into()), ("sk-live-123".into(), "<KEY>".into())])
}

#[test]
fn auth_and_session_headers_are_dropped_by_name() {
    let h = vec![
        ("Authorization".into(), "Bearer abc".into()),
        ("x-api-key".into(), "k".into()),
        ("anthropic-auth-token".into(), "t".into()),
        ("Cookie".into(), "a=b".into()),
        ("x-claude-code-session-id".into(), "uuid".into()),
        ("anthropic-version".into(), "2023-06-01".into()),
    ];
    let (kept, dropped) = r().headers(&h);
    assert_eq!(kept.keys().collect::<Vec<_>>(), ["anthropic-version"]);
    assert_eq!(dropped.len(), 5);
}

#[test]
fn system_text_tool_descriptions_and_reminders_become_markers() {
    let body = json!({
        "model": "m",
        "metadata": {"user_id": "someone"},
        "system": [{"type": "text", "text": "secret prompt"}],
        "tools": [{"name": "Read", "description": "long text here", "input_schema": {"type": "object", "properties": {"path": {"description": "kept"}}}}],
        "messages": [{"role": "user", "content": [
            {"type": "text", "text": "<system-reminder>claude.md</system-reminder>"},
            {"type": "text", "text": "read /scratch/run/notes.txt with sk-live-123"}
        ]}]
    });
    let out = r().request(&body);
    assert_eq!(out["system"][0]["text"], "<redacted: 13 chars>");
    assert_eq!(out["tools"][0]["name"], "Read");
    assert_eq!(out["tools"][0]["description"], "<redacted: 14 chars>");
    assert_eq!(out["tools"][0]["input_schema"]["properties"]["path"]["description"], "kept");
    assert_eq!(out["metadata"]["user_id"], "<redacted>");
    assert_eq!(out["messages"][0]["content"][0]["text"], "<redacted: 44 chars>");
    assert_eq!(out["messages"][0]["content"][1]["text"], "read <CWD>/notes.txt with <KEY>");
}

#[test]
fn a_system_role_message_and_response_headers_are_cleaned() {
    let body = json!({"messages": [
        {"role": "user", "content": "plain prompt"},
        {"role": "system", "content": "# Environment\ncwd /x"},
        {"role": "system", "content": [{"type": "text", "text": "abc"}]}
    ]});
    let out = r().request(&body);
    assert_eq!(out["messages"][0]["content"], "plain prompt");
    assert_eq!(out["messages"][1]["content"], "<redacted: 20 chars>");
    assert_eq!(out["messages"][2]["content"][0]["text"], "<redacted: 3 chars>");
    let h = r().response_headers(&[("Content-Type".into(), "text/event-stream".into()), ("x-request-id".into(), "z".into())]);
    assert_eq!(h.keys().collect::<Vec<_>>(), ["content-type"]);
}

#[test]
fn home_becomes_a_placeholder_in_text() {
    let home = dirs::home_dir().map_or_else(String::new, |h| h.to_string_lossy().into_owned());
    if home.is_empty() {
        return;
    }
    assert_eq!(r().text(&format!("{home}/x")), "<HOME>/x");
}
