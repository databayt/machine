//! The three recorded exchanges (`fixtures/tap/`, see docs/agent-wire.md) against the Anthropic-format reader.

use serde_json::Value;

use super::{
    model::{MALFORMED_KEY, StopReason},
    wire_tests::assemble,
};

const FIXTURES: [&str; 3] = [include_str!("fixtures/tap/001.json"), include_str!("fixtures/tap/002.json"), include_str!("fixtures/tap/003.json")];

fn fixture(i: usize) -> Value {
    serde_json::from_str(FIXTURES[i]).unwrap()
}

#[test]
fn recorded_streams_assemble_the_same_at_every_chunk_size() {
    let wants = [(StopReason::ToolUse, "Read"), (StopReason::ToolUse, "Bash"), (StopReason::EndTurn, "")];
    for (i, (stop, tool)) in wants.into_iter().enumerate() {
        let sse = fixture(i)["response"]["body"].as_str().unwrap().to_owned();
        let (base, base_events) = assemble(sse.as_bytes(), sse.len());
        for size in [1, 2, 5, 13, 100] {
            assert_eq!(assemble(sse.as_bytes(), size), (base.clone(), base_events.clone()), "fixture {i}, chunk size {size}");
        }
        assert_eq!(base.stop, stop, "fixture {i}");
        assert!(base.usage.output_tokens > 0 && base.usage.cache_read_tokens > 0, "usage arrives in message_delta, not message_start");
        let uses = base.message.tool_uses();
        assert_eq!(uses.first().map_or("", |u| u.1), tool);
        assert!(uses.iter().all(|u| u.2.is_object() && u.2.get(MALFORMED_KEY).is_none()), "tool input parsed: {uses:?}");
        assert_ne!(base.message.content, Vec::new());
    }
    let (r, _) = assemble(fixture(2)["response"]["body"].as_str().unwrap().as_bytes(), 3);
    assert!(r.message.text().contains("notes.txt"));
}

#[test]
fn recorded_requests_have_the_shape_the_body_builder_mirrors() {
    for i in 0..3 {
        let b = &fixture(i)["request"]["body"];
        assert_eq!(b["stream"], true);
        assert!(b["tools"].as_array().unwrap().iter().all(|t| t["name"].is_string() && t["input_schema"]["type"] == "object"));
        let last = b["messages"].as_array().unwrap().last().unwrap();
        assert_eq!(last["content"].as_array().unwrap().last().unwrap()["cache_control"]["type"], "ephemeral", "the newest turn carries a cache breakpoint");
    }
    let msgs = fixture(2)["request"]["body"]["messages"].as_array().unwrap().clone();
    let uses: Vec<&str> = msgs.iter().filter(|m| m["role"] == "assistant").flat_map(|m| m["content"].as_array().unwrap()).filter(|c| c["type"] == "tool_use").map(|c| c["id"].as_str().unwrap()).collect();
    let answers: Vec<&str> = msgs.iter().filter(|m| m["role"] == "user").flat_map(|m| m["content"].as_array().into_iter().flatten()).filter(|c| c["type"] == "tool_result").map(|c| c["tool_use_id"].as_str().unwrap()).collect();
    assert_eq!(uses, answers, "every call answered once, in order");
}

#[test]
fn recorded_fixtures_hold_no_secret_and_no_prompt_text() {
    for (i, f) in FIXTURES.iter().enumerate() {
        for needle in ["sk-", "Bearer", "/Users/", "placeholder"] {
            assert!(!f.contains(needle), "fixture {i} holds {needle}");
        }
        let v = fixture(i);
        let names: Vec<&String> = v["request"]["headers"].as_object().unwrap().keys().collect();
        assert!(names.iter().all(|n| !["authorization", "x-api-key", "cookie"].contains(&n.as_str())), "{names:?}");
        assert!(v["request"]["body"]["tools"].as_array().unwrap().iter().all(|t| t["description"].as_str().unwrap().starts_with("<redacted: ")));
        assert!(v["request"]["body"]["system"].as_array().unwrap().iter().all(|s| s["text"].as_str().unwrap().starts_with("<redacted: ")));
    }
}
