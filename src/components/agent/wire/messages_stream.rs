//! Turns the Anthropic streaming events into one assistant message. Pure: `apply` takes one event's JSON text.

use std::collections::BTreeMap;

use serde_json::Value;

use super::{WireError, WireEvent};
use crate::agent::model::{Block, MALFORMED_KEY, Message, Response, StopReason, Usage};

enum Partial {
    Text(String),
    Thinking { text: String, signature: Option<String> },
    Tool { id: String, name: String, json: String },
    /// A block type this loop does not use (kept out of the transcript).
    Other,
}

#[derive(Default)]
pub struct Assembler {
    blocks: BTreeMap<u64, Partial>,
    usage: Usage,
    stop: Option<StopReason>,
    stopped: bool,
}

fn s(v: &Value, k: &str) -> String {
    v.get(k).and_then(Value::as_str).unwrap_or_default().to_owned()
}

fn n(v: &Value, k: &str) -> u64 {
    v.get(k).and_then(Value::as_u64).unwrap_or(0)
}

/// The tool input a model streamed: empty means no arguments; broken JSON is kept under [`MALFORMED_KEY`].
#[must_use]
pub fn parse_input(raw: &str) -> Value {
    if raw.trim().is_empty() {
        return Value::Object(serde_json::Map::new());
    }
    match serde_json::from_str::<Value>(raw) {
        Ok(v @ Value::Object(_)) => v,
        _ => serde_json::json!({ MALFORMED_KEY: raw }),
    }
}

pub(super) fn stop_reason(raw: &str) -> StopReason {
    match raw {
        "end_turn" => StopReason::EndTurn,
        "tool_use" => StopReason::ToolUse,
        "max_tokens" => StopReason::MaxTokens,
        "stop_sequence" => StopReason::StopSequence,
        other => StopReason::Other(other.to_owned()),
    }
}

impl Assembler {
    fn take_usage(&mut self, u: &Value) {
        let set = |slot: &mut u64, v: u64| {
            if v > 0 {
                *slot = v;
            }
        };
        set(&mut self.usage.input_tokens, n(u, "input_tokens"));
        set(&mut self.usage.output_tokens, n(u, "output_tokens"));
        set(&mut self.usage.cache_read_tokens, n(u, "cache_read_input_tokens"));
        set(&mut self.usage.cache_write_tokens, n(u, "cache_creation_input_tokens"));
    }

    /// Applies one event (the `data:` text of an SSE event). Events for the caller go to `out`.
    ///
    /// # Errors
    /// On an `error` event, or JSON that does not parse.
    pub fn apply(&mut self, data: &str, out: &mut Vec<WireEvent>) -> Result<(), WireError> {
        let ev: Value = serde_json::from_str(data).map_err(|e| WireError::Stream(format!("bad event: {e}")))?;
        let idx = n(&ev, "index");
        match ev.get("type").and_then(Value::as_str).unwrap_or_default() {
            "message_start" => {
                if let Some(u) = ev.pointer("/message/usage") {
                    self.take_usage(u);
                }
            }
            "content_block_start" => {
                let b = ev.get("content_block").cloned().unwrap_or_default();
                let part = match s(&b, "type").as_str() {
                    "text" => Partial::Text(s(&b, "text")),
                    "thinking" => Partial::Thinking { text: s(&b, "thinking"), signature: None },
                    "tool_use" => {
                        let (id, name) = (s(&b, "id"), s(&b, "name"));
                        out.push(WireEvent::ToolStart { id: id.clone(), name: name.clone() });
                        Partial::Tool { id, name, json: String::new() }
                    }
                    _ => Partial::Other,
                };
                self.blocks.insert(idx, part);
            }
            "content_block_delta" => self.delta(idx, ev.get("delta").unwrap_or(&Value::Null), out),
            "message_delta" => {
                if let Some(r) = ev.pointer("/delta/stop_reason").and_then(Value::as_str) {
                    self.stop = Some(stop_reason(r));
                }
                if let Some(u) = ev.get("usage") {
                    self.take_usage(u);
                }
            }
            "message_stop" => self.stopped = true,
            "error" => {
                let e = ev.get("error").unwrap_or(&Value::Null);
                return Err(WireError::Model(format!("{}: {}", s(e, "type"), s(e, "message"))));
            }
            _ => {}
        }
        Ok(())
    }

    fn delta(&mut self, idx: u64, d: &Value, out: &mut Vec<WireEvent>) {
        let Some(part) = self.blocks.get_mut(&idx) else { return };
        match (d.get("type").and_then(Value::as_str).unwrap_or_default(), part) {
            ("text_delta", Partial::Text(t)) => {
                let add = s(d, "text");
                t.push_str(&add);
                out.push(WireEvent::Text(add));
            }
            ("thinking_delta", Partial::Thinking { text, .. }) => {
                let add = s(d, "thinking");
                text.push_str(&add);
                out.push(WireEvent::Thinking(add));
            }
            ("signature_delta", Partial::Thinking { signature, .. }) => {
                signature.get_or_insert_with(String::new).push_str(&s(d, "signature"));
            }
            ("input_json_delta", Partial::Tool { json, .. }) => json.push_str(&s(d, "partial_json")),
            _ => {}
        }
    }

    /// The finished answer.
    ///
    /// # Errors
    /// When the stream ended before `message_stop`.
    pub fn finish(self) -> Result<Response, WireError> {
        if !self.stopped {
            return Err(WireError::Stream("the stream ended before message_stop".into()));
        }
        let content = self
            .blocks
            .into_values()
            .filter_map(|p| match p {
                Partial::Text(t) if t.is_empty() => None,
                Partial::Text(text) => Some(Block::Text { text }),
                Partial::Thinking { text, signature } => Some(Block::Thinking { thinking: text, signature }),
                Partial::Tool { id, name, json } => Some(Block::ToolUse { id, name, input: parse_input(&json) }),
                Partial::Other => None,
            })
            .collect();
        Ok(Response { message: Message::assistant(content), stop: self.stop.unwrap_or(StopReason::EndTurn), usage: self.usage })
    }
}
