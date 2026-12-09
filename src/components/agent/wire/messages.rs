//! The Anthropic-format adapter: `POST {base}/v1/messages` with `stream: true`, read as SSE over `bytes_stream`.
//! Used for Anthropic-format gateways (`OmniRoute`, Free Claude Code) and, later, the API itself.

use std::time::Duration;

use futures_util::StreamExt as _;
use serde_json::{Value, json};
use tokio::sync::mpsc;

use super::{
    Auth, BoxFut, Wire, WireError, WireEvent,
    messages_stream::Assembler,
    sse::SseParser,
    with_retry,
};
use crate::agent::model::{Block, Message, Request, ResultBlock, Response, Role};

pub struct Messages {
    client: reqwest::Client,
    base: String,
    auth: Auth,
    backoff: Duration,
    max_retries: u32,
}

impl Messages {
    #[must_use]
    pub fn new(base: &str, auth: Auth) -> Self {
        Self { client: reqwest::Client::new(), base: base.trim_end_matches('/').to_owned(), auth, backoff: Duration::from_millis(800), max_retries: 3 }
    }

    /// A shorter first pause (tests).
    #[must_use]
    pub fn with_backoff(mut self, d: Duration) -> Self {
        self.backoff = d;
        self
    }

    async fn once(&self, req: &Request, tx: &mpsc::Sender<WireEvent>) -> Result<Response, WireError> {
        let mut http = self
            .client
            .post(format!("{}/v1/messages", self.base))
            .header("anthropic-version", "2023-06-01")
            .header("accept", "text/event-stream")
            .json(&body(req));
        http = match &self.auth {
            Auth::None => http,
            Auth::Bearer(k) => http.bearer_auth(k),
            Auth::ApiKey(k) => http.header("x-api-key", k),
        };
        let resp = http.send().await.map_err(|e| WireError::Network(e.to_string()))?;
        let status = resp.status();
        if !status.is_success() {
            let text = resp.text().await.unwrap_or_default();
            return Err(WireError::Status { status: status.as_u16(), body: text.chars().take(500).collect() });
        }
        let (mut stream, mut parser, mut asm) = (resp.bytes_stream(), SseParser::new(), Assembler::default());
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|e| WireError::Network(e.to_string()))?;
            feed(&mut parser, &mut asm, &chunk, tx).await?;
        }
        if let Some(last) = parser.finish() {
            let mut out = Vec::new();
            asm.apply(&last.data, &mut out)?;
        }
        asm.finish()
    }
}

/// Feeds one network chunk through the parser and assembler, forwarding what it produced.
pub(super) async fn feed(parser: &mut SseParser, asm: &mut Assembler, chunk: &[u8], tx: &mpsc::Sender<WireEvent>) -> Result<(), WireError> {
    for ev in parser.push(chunk) {
        if ev.data.is_empty() {
            continue;
        }
        let mut out = Vec::new();
        asm.apply(&ev.data, &mut out)?;
        for e in out {
            let _ = tx.send(e).await;
        }
    }
    Ok(())
}

impl Wire for Messages {
    fn stream<'a>(&'a self, req: &'a Request, tx: mpsc::Sender<WireEvent>) -> BoxFut<'a, Result<Response, WireError>> {
        Box::pin(async move { with_retry(self.backoff, self.max_retries, &tx, || self.once(req, &tx)).await })
    }
}

fn ephemeral(block: &mut Value) {
    block["cache_control"] = json!({"type": "ephemeral"});
}

fn result_block(b: &ResultBlock) -> Value {
    match b {
        ResultBlock::Text { text } => json!({"type": "text", "text": text}),
        ResultBlock::Image { media_type, data } => image(media_type, data),
    }
}

fn image(media_type: &str, data: &str) -> Value {
    json!({"type": "image", "source": {"type": "base64", "media_type": media_type, "data": data}})
}

fn block(b: &Block) -> Option<Value> {
    Some(match b {
        Block::Text { text } if text.is_empty() => return None,
        Block::Text { text } => json!({"type": "text", "text": text}),
        // Without a signature the thinking came from a model that does not sign: it cannot be replayed.
        Block::Thinking { thinking, signature: Some(sig) } => json!({"type": "thinking", "thinking": thinking, "signature": sig}),
        Block::Thinking { .. } => return None,
        Block::ToolUse { id, name, input } => json!({"type": "tool_use", "id": id, "name": name, "input": input}),
        Block::ToolResult { tool_use_id, content, is_error } => {
            let parts: Vec<Value> = if content.is_empty() {
                vec![json!({"type": "text", "text": "(no output)"})]
            } else {
                content.iter().map(result_block).collect()
            };
            json!({"type": "tool_result", "tool_use_id": tool_use_id, "content": parts, "is_error": is_error})
        }
        Block::Image { media_type, data } => image(media_type, data),
    })
}

/// The request body: system, tools and the last user turn carry a cache breakpoint each.
#[must_use]
pub fn body(req: &Request) -> Value {
    let mut messages: Vec<Value> = req
        .messages
        .iter()
        .map(|m: &Message| {
            let role = if m.role == Role::User { "user" } else { "assistant" };
            json!({"role": role, "content": m.content.iter().filter_map(block).collect::<Vec<_>>()})
        })
        .collect();
    if let Some(last) = messages.iter_mut().rev().find(|m| m["role"] == "user")
        && let Some(b) = last["content"].as_array_mut().and_then(|a| a.last_mut())
    {
        ephemeral(b);
    }
    let mut system: Vec<Value> = req.system.iter().map(|t| json!({"type": "text", "text": t})).collect();
    if let Some(l) = system.last_mut() {
        ephemeral(l);
    }
    let mut tools: Vec<Value> =
        req.tools.iter().map(|t| json!({"name": t.name, "description": t.description, "input_schema": t.schema})).collect();
    if let Some(l) = tools.last_mut() {
        ephemeral(l);
    }
    let mut b = json!({"model": req.model, "max_tokens": req.max_tokens, "stream": true, "messages": messages});
    if !system.is_empty() {
        b["system"] = Value::Array(system);
    }
    if !tools.is_empty() {
        b["tools"] = Value::Array(tools);
    }
    b
}
