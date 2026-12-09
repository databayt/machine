//! Compaction: when the context is nearly full, the same model summarises everything but the last few turns.

use serde_json::Value;
use tokio::sync::mpsc;

use super::{
    model::{Block, Message, Request, ResultBlock, Role},
    wire::{Wire, WireError},
};

const RESULT_CAP: usize = 1500;

/// Where the kept tail starts: the assistant message that opens the last `keep` assistant turns. Everything
/// before it ends on a user message, so the prefix holds only complete `tool_use` / `tool_result` pairs.
#[must_use]
pub fn cut_point(messages: &[Message], keep: usize) -> Option<usize> {
    let assistants: Vec<usize> = messages.iter().enumerate().filter(|(_, m)| m.role == Role::Assistant).map(|(i, _)| i).collect();
    let cut = *assistants.get(assistants.len().checked_sub(keep.max(1))?)?;
    (cut > 0).then_some(cut)
}

fn clip(s: &str) -> String {
    if s.chars().count() <= RESULT_CAP { s.to_owned() } else { format!("{}... (cut)", s.chars().take(RESULT_CAP).collect::<String>()) }
}

/// The messages as plain text, so a summary call needs no tools and no `tool_use` blocks.
#[must_use]
pub fn render(messages: &[Message]) -> String {
    let mut out = String::new();
    for m in messages {
        for b in &m.content {
            let line = match b {
                Block::Text { text } => format!("[{}] {text}", if m.role == Role::User { "user" } else { "assistant" }),
                Block::ToolUse { name, input, .. } => format!("[assistant called {name}] {input}"),
                Block::ToolResult { content, is_error, .. } => {
                    let text: Vec<String> = content
                        .iter()
                        .map(|c| match c {
                            ResultBlock::Text { text } => clip(text),
                            ResultBlock::Image { .. } => "(image)".into(),
                        })
                        .collect();
                    format!("[tool result{}] {}", if *is_error { " (error)" } else { "" }, text.join("\n"))
                }
                Block::Thinking { .. } | Block::Image { .. } => continue,
            };
            out.push_str(&line);
            out.push('\n');
        }
    }
    out
}

pub const INSTRUCTION: &str = "Summarise the work transcript below so that someone who has not seen it can carry on. \
Keep: the goal, decisions made, files read or changed (with paths), what is done, what is still open, and any \
fact that must not be lost. Write plain prose and short lists. Do not call tools.";

/// Summarises all but the last `keep` turns. `None` when there is nothing old enough to fold.
///
/// # Errors
/// When the summary call fails.
pub async fn compact(wire: &dyn Wire, model: &str, max_tokens: u32, messages: &[Message], keep: usize) -> Result<Option<Vec<Message>>, WireError> {
    let Some(cut) = cut_point(messages, keep) else { return Ok(None) };
    let req = Request {
        model: model.to_owned(),
        system: vec!["You condense long agent transcripts into a faithful summary.".into()],
        tools: Vec::new(),
        messages: vec![Message::user_text(format!("{INSTRUCTION}\n\n<transcript>\n{}</transcript>", render(&messages[..cut])))],
        max_tokens,
    };
    let (tx, mut rx) = mpsc::channel(16);
    let (res, ()) = tokio::join!(wire.stream(&req, tx), async { while rx.recv().await.is_some() {} });
    let summary = res?.message.text();
    if summary.trim().is_empty() {
        return Err(WireError::Stream("the summary came back empty".into()));
    }
    let mut next = vec![Message::user_text(format!("Summary of the earlier part of this conversation (compacted):\n\n{summary}"))];
    next.extend_from_slice(&messages[cut..]);
    Ok(Some(next))
}

/// A tool input as a short string for logs.
#[must_use]
pub fn preview(v: &Value) -> String {
    clip(&v.to_string()).chars().take(200).collect()
}
