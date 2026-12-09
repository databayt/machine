//! The `OpenAI` chat-completions adapter: `POST {base}/chat/completions` with `stream: true`. Used for the local
//! llama-server and for NVIDIA direct (`base` ends in `/v1`).

use std::time::Duration;

use futures_util::StreamExt as _;
use serde_json::{Value, json};
use tokio::sync::mpsc;

use super::{Auth, BoxFut, Wire, WireError, WireEvent, chat_stream::ChatAssembler, sse::SseParser, with_retry};
use crate::agent::model::{Block, Message, Request, ResultBlock, Response, Role};

pub struct Chat {
    client: reqwest::Client,
    base: String,
    auth: Auth,
    backoff: Duration,
    max_retries: u32,
}

impl Chat {
    #[must_use]
    pub fn new(base: &str, auth: Auth) -> Self {
        Self { client: reqwest::Client::new(), base: base.trim_end_matches('/').to_owned(), auth, backoff: Duration::from_millis(800), max_retries: 3 }
    }

    #[must_use]
    pub fn with_backoff(mut self, d: Duration) -> Self {
        self.backoff = d;
        self
    }

    async fn once(&self, req: &Request, tx: &mpsc::Sender<WireEvent>) -> Result<Response, WireError> {
        let mut http = self.client.post(format!("{}/chat/completions", self.base)).header("accept", "text/event-stream").json(&body(req));
        if let Auth::Bearer(k) | Auth::ApiKey(k) = &self.auth {
            http = http.bearer_auth(k);
        }
        let resp = http.send().await.map_err(|e| WireError::Network(e.to_string()))?;
        let status = resp.status();
        if !status.is_success() {
            let text = resp.text().await.unwrap_or_default();
            return Err(WireError::Status { status: status.as_u16(), body: text.chars().take(500).collect() });
        }
        let (mut stream, mut parser, mut asm) = (resp.bytes_stream(), SseParser::new(), ChatAssembler::default());
        let pump = |events: Vec<super::sse::SseEvent>, asm: &mut ChatAssembler| -> Result<Vec<WireEvent>, WireError> {
            let mut out = Vec::new();
            for ev in events.into_iter().filter(|e| !e.data.is_empty()) {
                asm.apply(&ev.data, &mut out)?;
            }
            Ok(out)
        };
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|e| WireError::Network(e.to_string()))?;
            for e in pump(parser.push(&chunk), &mut asm)? {
                let _ = tx.send(e).await;
            }
        }
        pump(parser.finish().into_iter().collect(), &mut asm)?;
        asm.finish()
    }
}

impl Wire for Chat {
    fn stream<'a>(&'a self, req: &'a Request, tx: mpsc::Sender<WireEvent>) -> BoxFut<'a, Result<Response, WireError>> {
        Box::pin(async move { with_retry(self.backoff, self.max_retries, &tx, || self.once(req, &tx)).await })
    }
}

fn data_uri(media_type: &str, data: &str) -> Value {
    json!({"type": "image_url", "image_url": {"url": format!("data:{media_type};base64,{data}")}})
}

fn result_text(content: &[ResultBlock]) -> String {
    let mut parts: Vec<String> = content
        .iter()
        .map(|b| match b {
            ResultBlock::Text { text } => text.clone(),
            ResultBlock::Image { .. } => "(an image follows in the next message)".into(),
        })
        .collect();
    if parts.is_empty() {
        parts.push("(no output)".into());
    }
    parts.join("\n")
}

fn assistant(m: &Message) -> Value {
    let text = m.text();
    let calls: Vec<Value> = m
        .tool_uses()
        .into_iter()
        .map(|(id, name, input)| json!({"id": id, "type": "function", "function": {"name": name, "arguments": input.to_string()}}))
        .collect();
    let mut v = json!({"role": "assistant", "content": text});
    if !calls.is_empty() {
        v["tool_calls"] = Value::Array(calls);
    }
    v
}

/// A user message becomes: one `tool` message per result, in order, then a user message for the rest (and for
/// any image a tool returned, which the `tool` role cannot carry).
fn user(m: &Message, out: &mut Vec<Value>) {
    let mut parts: Vec<Value> = Vec::new();
    let mut result_images: Vec<Value> = Vec::new();
    for b in &m.content {
        match b {
            Block::ToolResult { tool_use_id, content, is_error } => {
                let text = result_text(content);
                let text = if *is_error { format!("Error: {text}") } else { text };
                out.push(json!({"role": "tool", "tool_call_id": tool_use_id, "content": text}));
                for c in content {
                    if let ResultBlock::Image { media_type, data } = c {
                        result_images.push(data_uri(media_type, data));
                    }
                }
            }
            Block::Text { text } if !text.is_empty() => parts.push(json!({"type": "text", "text": text})),
            Block::Image { media_type, data } => parts.push(data_uri(media_type, data)),
            _ => {}
        }
    }
    if !result_images.is_empty() {
        let mut c = vec![json!({"type": "text", "text": "Image returned by the tool call above:"})];
        c.extend(result_images);
        out.push(json!({"role": "user", "content": c}));
    }
    if !parts.is_empty() {
        out.push(json!({"role": "user", "content": parts}));
    }
}

#[must_use]
pub fn body(req: &Request) -> Value {
    let mut messages: Vec<Value> = Vec::new();
    if !req.system.is_empty() {
        messages.push(json!({"role": "system", "content": req.system.join("\n\n")}));
    }
    for m in &req.messages {
        match m.role {
            Role::Assistant => messages.push(assistant(m)),
            Role::User => user(m, &mut messages),
        }
    }
    let mut b = json!({
        "model": req.model, "max_tokens": req.max_tokens, "stream": true,
        "stream_options": {"include_usage": true}, "messages": messages,
    });
    if !req.tools.is_empty() {
        let tools: Vec<Value> = req
            .tools
            .iter()
            .map(|t| json!({"type": "function", "function": {"name": t.name, "description": t.description, "parameters": t.schema}}))
            .collect();
        b["tools"] = Value::Array(tools);
    }
    b
}
