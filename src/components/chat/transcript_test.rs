use serde_json::json;

use super::*;

fn lines(all: &[Value]) -> String {
    all.iter().map(Value::to_string).collect::<Vec<_>>().join("\n")
}

#[test]
fn a_transcript_reads_back_as_turns_with_their_steps() {
    let raw = lines(&[
        json!({"type": "user", "message": {"content": "Context: tech › desktop\n\nWorking in machine for the tech department.\n\nFix the row\n\nand the dot"}}),
        json!({"type": "assistant", "message": {"content": [{"type": "text", "text": "Looking."}, {"type": "tool_use", "id": "a", "name": "Edit", "input": {"file_path": "x.ts"}}]}}),
        json!({"type": "user", "toolUseResult": {"structuredPatch": [{"lines": ["-a", "+b"]}]}, "message": {"content": [{"type": "tool_result", "tool_use_id": "a", "content": "updated"}]}}),
        json!({"type": "assistant", "isSidechain": true, "message": {"content": [{"type": "text", "text": "a sub-agent"}]}}),
        json!({"type": "user", "isMeta": true, "message": {"content": [{"type": "text", "text": "Base directory for this skill: /x"}]}}),
        json!({"type": "user", "message": {"content": "<command-message>qa</command-message>\n<command-name>/qa</command-name>\n<command-args>admission</command-args>"}}),
        json!({"type": "assistant", "message": {"content": [{"type": "text", "text": "Done."}]}}),
    ]);
    let turns = parse(&format!("{raw}\nnot json"));
    assert_eq!(turns.iter().map(|t| t.user.as_str()).collect::<Vec<_>>(), ["Fix the row\n\nand the dot", "/qa admission"]);
    assert_eq!(turns[0].events.len(), 3);
    assert!(matches!(&turns[0].events[2], Event::ToolResult { preview, diff: true, .. } if preview == "-a\n+b"));
    assert_eq!(turns[1].events, [Event::Text { text: "Done.".into() }]);
}

#[test]
fn words_the_person_typed_are_never_dropped_whole() {
    assert_eq!(words("Working in the office today?").as_deref(), Some("Working in the office today?"));
    assert_eq!(words("Context: only this").as_deref(), Some("Context: only this"));
    let handed = "Earlier conversation with another agent, given for context only.\n<earlier-conversation>\na\n\nb\n</earlier-conversation>\n\ngo on";
    assert_eq!(words(handed).as_deref(), Some("go on"));
    assert_eq!(words("<system-reminder>x</system-reminder>"), None);
}

#[test]
fn only_the_newest_turns_come_back() {
    let all: Vec<Value> = (0..60).map(|i| json!({"type": "user", "message": {"content": format!("m{i}")}})).collect();
    let turns = parse(&lines(&all));
    assert_eq!((turns.len(), turns[0].user.as_str()), (TURNS_MAX, "m20"));
}
