use std::time::Duration;

use serde_json::{Value, json};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    sync::mpsc,
};

use super::{
    model::{Block, MALFORMED_KEY, Message, Request, ResultBlock, Role, StopReason, ToolSpec},
    wire::{
        Auth, Wire, WireEvent,
        chat::{self, Chat},
        chat_stream::ChatAssembler,
        messages::{self, Messages},
        messages_stream::Assembler,
        sse::SseParser,
    },
};

/// Feeds `sse` to the Anthropic assembler in pieces of `size` bytes.
pub(super) fn assemble(sse: &[u8], size: usize) -> (super::model::Response, Vec<WireEvent>) {
    let (mut p, mut a, mut events) = (SseParser::new(), Assembler::default(), Vec::new());
    for chunk in sse.chunks(size) {
        for ev in p.push(chunk) {
            a.apply(&ev.data, &mut events).unwrap();
        }
    }
    if let Some(ev) = p.finish() {
        a.apply(&ev.data, &mut events).unwrap();
    }
    (a.finish().unwrap(), events)
}

fn ev(name: &str, data: &Value) -> String {
    format!("event: {name}\ndata: {data}\n\n")
}

fn tool_stream() -> String {
    let start = json!({"type": "message_start", "message": {"id": "m", "usage": {"input_tokens": 11, "cache_read_input_tokens": 4, "output_tokens": 1}}});
    let parts = ["{\"path\": \"src/é", "ntry.rs\", \"off", "set\": 3}"];
    let mut s = ev("message_start", &start);
    s += &ev("ping", &json!({"type": "ping"}));
    s += &ev("content_block_start", &json!({"type": "content_block_start", "index": 0, "content_block": {"type": "thinking", "thinking": ""}}));
    s += &ev("content_block_delta", &json!({"type": "content_block_delta", "index": 0, "delta": {"type": "thinking_delta", "thinking": "hm"}}));
    s += &ev("content_block_delta", &json!({"type": "content_block_delta", "index": 0, "delta": {"type": "signature_delta", "signature": "SIG"}}));
    s += &ev("content_block_stop", &json!({"type": "content_block_stop", "index": 0}));
    s += &ev("content_block_start", &json!({"type": "content_block_start", "index": 1, "content_block": {"type": "text", "text": ""}}));
    s += &ev("content_block_delta", &json!({"type": "content_block_delta", "index": 1, "delta": {"type": "text_delta", "text": "Look"}}));
    s += &ev("content_block_delta", &json!({"type": "content_block_delta", "index": 1, "delta": {"type": "text_delta", "text": "ing…"}}));
    s += &ev("content_block_stop", &json!({"type": "content_block_stop", "index": 1}));
    s += &ev("content_block_start", &json!({"type": "content_block_start", "index": 2, "content_block": {"type": "tool_use", "id": "toolu_1", "name": "read", "input": {}}}));
    for p in parts {
        s += &ev("content_block_delta", &json!({"type": "content_block_delta", "index": 2, "delta": {"type": "input_json_delta", "partial_json": p}}));
    }
    s += &ev("content_block_stop", &json!({"type": "content_block_stop", "index": 2}));
    s += &ev("message_delta", &json!({"type": "message_delta", "delta": {"stop_reason": "tool_use"}, "usage": {"output_tokens": 42}}));
    s + &ev("message_stop", &json!({"type": "message_stop"}))
}

#[test]
fn sse_parser_survives_any_split_crlf_comments_and_multibyte_text() {
    let text = "event: a\r\n: a comment\r\ndata: one\r\ndata: tw\u{f6}\r\n\r\ndata: last";
    let whole: Vec<_> = {
        let mut p = SseParser::new();
        let mut v = p.push(text.as_bytes());
        v.extend(p.finish());
        v
    };
    assert_eq!(whole.len(), 2);
    assert_eq!((whole[0].event.as_deref(), whole[0].data.as_str()), (Some("a"), "one\ntw\u{f6}"));
    assert_eq!(whole[1].data, "last", "an event without its blank line still counts");
    for size in 1..text.len() {
        let mut p = SseParser::new();
        let mut v: Vec<_> = text.as_bytes().chunks(size).flat_map(|c| p.push(c)).collect();
        v.extend(p.finish());
        assert_eq!(v, whole, "chunk size {size}");
    }
}

#[test]
fn messages_stream_assembles_at_every_chunk_size_including_split_tool_json() {
    let sse = tool_stream();
    let (base, base_events) = assemble(sse.as_bytes(), sse.len());
    for size in [1, 2, 3, 5, 7, 11, 64] {
        let (r, events) = assemble(sse.as_bytes(), size);
        assert_eq!((&r, &events), (&base, &base_events), "chunk size {size}");
    }
    assert_eq!(base.stop, StopReason::ToolUse);
    assert_eq!((base.usage.input_tokens, base.usage.output_tokens, base.usage.cache_read_tokens), (11, 42, 4));
    assert_eq!(
        base.message.content,
        vec![
            Block::Thinking { thinking: "hm".into(), signature: Some("SIG".into()) },
            Block::Text { text: "Looking…".into() },
            Block::ToolUse { id: "toolu_1".into(), name: "read".into(), input: json!({"path": "src/éntry.rs", "offset": 3}) },
        ]
    );
    assert!(base_events.contains(&WireEvent::ToolStart { id: "toolu_1".into(), name: "read".into() }));
}

#[test]
fn a_tool_call_without_arguments_is_an_empty_object_and_broken_json_is_kept_raw() {
    assert_eq!(super::wire::messages_stream::parse_input(""), json!({}));
    assert_eq!(super::wire::messages_stream::parse_input("{\"a\": 1"), json!({ MALFORMED_KEY: "{\"a\": 1" }));
}

#[test]
fn an_error_event_and_a_truncated_stream_are_errors() {
    let mut a = Assembler::default();
    let e = a.apply(&json!({"type": "error", "error": {"type": "overloaded_error", "message": "busy"}}).to_string(), &mut Vec::new()).unwrap_err();
    assert!(e.overloaded());
    assert!(Assembler::default().finish().is_err());
}

fn chat_chunk(delta: &Value, finish: Option<&str>) -> String {
    format!("data: {}\n\n", json!({"choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}))
}

#[test]
fn chat_tool_calls_assemble_across_chunks_and_two_calls() {
    let mut s = chat_chunk(&json!({"role": "assistant", "content": "Checking"}), None);
    s += &chat_chunk(&json!({"tool_calls": [{"index": 0, "id": "call_a", "type": "function", "function": {"name": "list", "arguments": ""}}]}), None);
    s += &chat_chunk(&json!({"tool_calls": [{"index": 0, "function": {"arguments": "{\"dir\":"}}]}), None);
    s += &chat_chunk(&json!({"tool_calls": [{"index": 1, "id": "call_b", "function": {"name": "read", "arguments": "{\"path\":\"a\"}"}}]}), None);
    s += &chat_chunk(&json!({"tool_calls": [{"index": 0, "function": {"arguments": " \"src\"}"}}]}), Some("stop"));
    s += "data: ";
    s += &json!({"choices": [], "usage": {"prompt_tokens": 30, "completion_tokens": 9}}).to_string();
    s += "\n\n";
    s += "data: [DONE]\n\n";
    for size in [1, 4, 1000] {
        let (mut p, mut a, mut out) = (SseParser::new(), ChatAssembler::default(), Vec::new());
        for c in s.as_bytes().chunks(size) {
            for e in p.push(c) {
                a.apply(&e.data, &mut out).unwrap();
            }
        }
        let r = a.finish().unwrap();
        assert_eq!(r.stop, StopReason::ToolUse, "tool calls win over finish_reason stop");
        assert_eq!(r.message.tool_uses().len(), 2);
        assert_eq!(r.message.tool_uses()[0].2, &json!({"dir": "src"}));
        assert_eq!((r.usage.input_tokens, r.usage.output_tokens), (30, 9));
        assert_eq!(r.message.text(), "Checking");
    }
}

#[test]
fn chat_finish_reasons_map() {
    for (raw, want) in [("stop", StopReason::EndTurn), ("length", StopReason::MaxTokens)] {
        let mut a = ChatAssembler::default();
        a.apply(&json!({"choices": [{"delta": {"content": "x"}, "finish_reason": raw}]}).to_string(), &mut Vec::new()).unwrap();
        assert_eq!(a.finish().unwrap().stop, want);
    }
}

fn req(messages: Vec<Message>) -> Request {
    Request {
        model: "m".into(),
        system: vec!["s1".into(), "s2".into()],
        tools: vec![
            ToolSpec { name: "a".into(), description: "d".into(), schema: json!({"type": "object"}) },
            ToolSpec { name: "b".into(), description: "d".into(), schema: json!({"type": "object"}) },
        ],
        messages,
        max_tokens: 100,
    }
}

fn result(id: &str, content: Vec<ResultBlock>) -> Block {
    Block::ToolResult { tool_use_id: id.into(), content, is_error: false }
}

#[test]
fn messages_body_puts_cache_breakpoints_on_system_tools_and_last_user_turn() {
    let b = messages::body(&req(vec![
        Message::user_text("first"),
        Message::assistant(vec![Block::ToolUse { id: "t".into(), name: "a".into(), input: json!({}) }]),
        Message { role: Role::User, content: vec![result("t", vec![ResultBlock::Text { text: "r".into() }])] },
    ]));
    let cc = |v: &Value| v.get("cache_control").is_some();
    assert!(!cc(&b["system"][0]) && cc(&b["system"][1]));
    assert!(!cc(&b["tools"][0]) && cc(&b["tools"][1]));
    assert!(!cc(&b["messages"][0]["content"][0]) && cc(&b["messages"][2]["content"][0]));
    assert_eq!(b["messages"][2]["content"][0]["type"], "tool_result");
    assert_eq!(b["stream"], true);
}

#[test]
fn chat_body_maps_results_to_tool_messages_and_images_to_data_uris() {
    let png = ResultBlock::Image { media_type: "image/png".into(), data: "QUJD".into() };
    let b = chat::body(&req(vec![
        Message::user_text("hi"),
        Message::assistant(vec![
            Block::ToolUse { id: "t1".into(), name: "a".into(), input: json!({"x": 1}) },
            Block::ToolUse { id: "t2".into(), name: "b".into(), input: json!({}) },
        ]),
        Message { role: Role::User, content: vec![result("t1", vec![ResultBlock::Text { text: "one".into() }]), result("t2", vec![png])] },
    ]));
    let m = b["messages"].as_array().unwrap();
    assert_eq!(m[0], json!({"role": "system", "content": "s1\n\ns2"}));
    assert_eq!(m[2]["tool_calls"][0]["function"]["arguments"], "{\"x\":1}");
    assert_eq!((m[3]["role"].as_str(), m[3]["tool_call_id"].as_str(), m[3]["content"].as_str()), (Some("tool"), Some("t1"), Some("one")));
    assert_eq!(m[4]["role"], "tool");
    assert_eq!(m[5]["role"], "user");
    assert_eq!(m[5]["content"][1]["image_url"]["url"], "data:image/png;base64,QUJD");
    assert_eq!(b["tools"][0]["function"]["name"], "a");
    assert_eq!(b["stream_options"]["include_usage"], true);
}

/// A server that answers each connection with the next scripted `(status, body)` and closes it.
async fn mock(script: Vec<(u16, String)>) -> u16 {
    let l = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = l.local_addr().unwrap().port();
    tokio::spawn(async move {
        for (status, body) in script {
            let Ok((mut s, _)) = l.accept().await else { return };
            let mut buf = Vec::new();
            let mut chunk = [0u8; 4096];
            loop {
                let n = s.read(&mut chunk).await.unwrap_or(0);
                buf.extend_from_slice(&chunk[..n]);
                let text = String::from_utf8_lossy(&buf).into_owned();
                if n == 0 {
                    break;
                }
                if let Some(h) = text.find("\r\n\r\n") {
                    let want: usize = text[..h].to_lowercase().split("content-length:").nth(1).and_then(|r| r.split("\r\n").next()).and_then(|v| v.trim().parse().ok()).unwrap_or(0);
                    if buf.len() >= h + 4 + want {
                        break;
                    }
                }
            }
            let head = format!("HTTP/1.1 {status} X\r\ncontent-type: text/event-stream\r\ncontent-length: {}\r\nconnection: close\r\n\r\n", body.len());
            let _ = s.write_all(head.as_bytes()).await;
            let _ = s.write_all(body.as_bytes()).await;
        }
    });
    port
}

#[tokio::test]
async fn overload_is_retried_with_backoff_then_the_answer_arrives() {
    let port = mock(vec![(529, "{\"error\":\"overloaded\"}".into()), (429, "slow down".into()), (200, tool_stream())]).await;
    let w = Messages::new(&format!("http://127.0.0.1:{port}"), Auth::Bearer("k".into())).with_backoff(Duration::from_millis(1));
    let (tx, mut rx) = mpsc::channel(64);
    let r = w.stream(&req(vec![Message::user_text("hi")]), tx).await.unwrap();
    assert_eq!(r.message.tool_uses()[0].1, "read");
    let mut retries = 0;
    while let Ok(e) = rx.try_recv() {
        retries += usize::from(matches!(e, WireEvent::Retry { .. }));
    }
    assert_eq!(retries, 2);
}

#[tokio::test]
async fn a_hard_error_is_not_retried_and_retries_stop_at_three() {
    let port = mock(vec![(401, "no".into())]).await;
    let w = Messages::new(&format!("http://127.0.0.1:{port}"), Auth::None).with_backoff(Duration::from_millis(1));
    let e = w.stream(&req(vec![Message::user_text("hi")]), mpsc::channel(8).0).await.unwrap_err();
    assert!(matches!(e, super::wire::WireError::Status { status: 401, .. }));
    let port = mock(vec![(529, "x".into()); 4]).await;
    let w = Messages::new(&format!("http://127.0.0.1:{port}"), Auth::None).with_backoff(Duration::from_millis(1));
    let e = w.stream(&req(vec![Message::user_text("hi")]), mpsc::channel(8).0).await.unwrap_err();
    assert!(e.overloaded(), "gave up after the third retry: {e}");
}

#[tokio::test]
async fn the_chat_wire_streams_from_a_server() {
    let body = chat_chunk(&json!({"content": "hello"}), Some("stop")) + "data: [DONE]\n\n";
    let port = mock(vec![(200, body)]).await;
    let w = Chat::new(&format!("http://127.0.0.1:{port}/v1"), Auth::None);
    let r = w.stream(&req(vec![Message::user_text("hi")]), mpsc::channel(8).0).await.unwrap();
    assert_eq!(r.message.text(), "hello");
}
