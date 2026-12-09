//! Turns `OpenAI` chat-completions stream chunks into one assistant message. Pure.

use std::collections::BTreeMap;

use serde_json::Value;

use super::{WireError, WireEvent, messages_stream::parse_input};
use crate::agent::model::{Block, Message, Response, StopReason, Usage};

#[derive(Default)]
struct Call {
    id: String,
    name: String,
    args: String,
    announced: bool,
}

#[derive(Default)]
pub struct ChatAssembler {
    text: String,
    thinking: String,
    calls: BTreeMap<u64, Call>,
    finish: Option<String>,
    usage: Usage,
    seen: bool,
}

impl ChatAssembler {
    /// Applies one chunk (the `data:` text of an SSE event). `[DONE]` is a no-op.
    ///
    /// # Errors
    /// On an error object or JSON that does not parse.
    pub fn apply(&mut self, data: &str, out: &mut Vec<WireEvent>) -> Result<(), WireError> {
        if data.trim() == "[DONE]" {
            return Ok(());
        }
        let v: Value = serde_json::from_str(data).map_err(|e| WireError::Stream(format!("bad chunk: {e}")))?;
        if let Some(e) = v.get("error") {
            let msg = e.get("message").and_then(Value::as_str).map_or_else(|| e.to_string(), str::to_owned);
            return Err(WireError::Model(msg));
        }
        self.seen = true;
        if let Some(u) = v.get("usage").filter(|u| u.is_object()) {
            self.usage.input_tokens = u.get("prompt_tokens").and_then(Value::as_u64).unwrap_or(self.usage.input_tokens);
            self.usage.output_tokens = u.get("completion_tokens").and_then(Value::as_u64).unwrap_or(self.usage.output_tokens);
        }
        let Some(choice) = v.pointer("/choices/0") else { return Ok(()) };
        if let Some(r) = choice.get("finish_reason").and_then(Value::as_str) {
            self.finish = Some(r.to_owned());
        }
        let d = choice.get("delta").unwrap_or(&Value::Null);
        if let Some(t) = d.get("content").and_then(Value::as_str).filter(|t| !t.is_empty()) {
            self.text.push_str(t);
            out.push(WireEvent::Text(t.to_owned()));
        }
        let reasoning = d.get("reasoning_content").or_else(|| d.get("reasoning")).and_then(Value::as_str);
        if let Some(t) = reasoning.filter(|t| !t.is_empty()) {
            self.thinking.push_str(t);
            out.push(WireEvent::Thinking(t.to_owned()));
        }
        for tc in d.get("tool_calls").and_then(Value::as_array).into_iter().flatten() {
            let index = tc.get("index").and_then(Value::as_u64).unwrap_or(0);
            let call = self.calls.entry(index).or_default();
            if let Some(id) = tc.get("id").and_then(Value::as_str).filter(|i| !i.is_empty()) {
                id.clone_into(&mut call.id);
            }
            if let Some(n) = tc.pointer("/function/name").and_then(Value::as_str).filter(|n| !n.is_empty()) {
                call.name.push_str(n);
            }
            if let Some(a) = tc.pointer("/function/arguments").and_then(Value::as_str) {
                call.args.push_str(a);
            }
            if !call.announced && !call.name.is_empty() {
                call.announced = true;
                let id = if call.id.is_empty() { format!("call_{index}") } else { call.id.clone() };
                out.push(WireEvent::ToolStart { id, name: call.name.clone() });
            }
        }
        Ok(())
    }

    /// The finished answer. Any tool call counts as a tool stop, whatever `finish_reason` says.
    ///
    /// # Errors
    /// When the stream carried nothing.
    pub fn finish(self) -> Result<Response, WireError> {
        if !self.seen {
            return Err(WireError::Stream("the stream carried no chunks".into()));
        }
        let mut content = Vec::new();
        if !self.thinking.is_empty() {
            content.push(Block::Thinking { thinking: self.thinking, signature: None });
        }
        if !self.text.is_empty() {
            content.push(Block::Text { text: self.text });
        }
        let has_calls = !self.calls.is_empty();
        for (i, c) in self.calls {
            let id = if c.id.is_empty() { format!("call_{i}") } else { c.id };
            content.push(Block::ToolUse { id, name: c.name, input: parse_input(&c.args) });
        }
        let stop = match (has_calls, self.finish.as_deref()) {
            (true, _) => StopReason::ToolUse,
            (_, Some("length")) => StopReason::MaxTokens,
            (_, Some("stop") | None) => StopReason::EndTurn,
            (_, Some(other)) => StopReason::Other(other.to_owned()),
        };
        Ok(Response { message: Message::assistant(content), stop, usage: self.usage })
    }
}
