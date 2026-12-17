//! `chat_transcript` — the turns of a saved Claude Code conversation, so a chat opened again shows what was said and
//! done. The CLI keeps the transcript; this only reads it, through the same block reader the live stream uses.

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::carry::transcript_of;
use super::types::ChatError;
use crate::driver::{self, Event};

/// The newest turns a reopened chat shows.
const TURNS_MAX: usize = 40;

/// What the app writes before the person's words (`prompt.rs`): a paragraph that opens with one of these is not theirs.
const APP_HEADS: [&str; 6] = [
    "Context: ",
    "Company context (",
    "Machine state (",
    "Working in ",
    "Earlier conversation with another agent",
    crate::memory::inject::HEADER,
];

/// One exchange: what the person sent and the events of the answer.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "chat/types.ts")]
pub(crate) struct PastTurn {
    pub user: String,
    pub events: Vec<Event>,
}

/// The value between `<tag>` and `</tag>`.
fn tag<'a>(text: &'a str, name: &str) -> Option<&'a str> {
    let open = format!("<{name}>");
    let from = text.find(&open)? + open.len();
    let to = text[from..].find(&format!("</{name}>"))? + from;
    Some(text[from..to].trim())
}

/// The person's own words in a prompt as it was sent: the paragraphs the app put first are left out, and a command
/// the CLI stored as tags reads as it was typed.
fn words(raw: &str) -> Option<String> {
    let raw = raw.trim();
    if let Some(name) = tag(raw, "command-name") {
        let args = tag(raw, "command-args").unwrap_or_default();
        return Some(format!("{name} {args}").trim().to_owned());
    }
    if raw.starts_with('<') || raw.starts_with("[Request interrupted") {
        return None;
    }
    let mut rest = raw;
    while APP_HEADS.iter().any(|h| rest.starts_with(h)) {
        // Nothing after the paragraph: it was the whole message, so it was typed.
        let end = if rest.starts_with(APP_HEADS[4]) { rest.find("</earlier-conversation>") } else { Some(0) };
        let Some(gap) = end.and_then(|from| rest[from..].find("\n\n").map(|i| from + i)) else { break };
        rest = rest[gap..].trim_start();
    }
    (!rest.is_empty()).then(|| rest.to_owned())
}

/// What a `user` line says when a person typed it.
fn typed(v: &Value) -> Option<String> {
    if v["isMeta"] == true {
        return None;
    }
    match &v["message"]["content"] {
        Value::String(s) => words(s),
        Value::Array(parts) => {
            let text = parts.iter().filter(|p| p["type"] == "text").filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("\n");
            words(&text)
        }
        _ => None,
    }
}

/// Reads a transcript into its turns, oldest first. A line that does not parse is skipped.
pub(super) fn parse(jsonl: &str) -> Vec<PastTurn> {
    let mut turns: Vec<PastTurn> = Vec::new();
    for v in jsonl.lines().filter_map(|l| serde_json::from_str::<Value>(l).ok()) {
        if v["isSidechain"] == true || !matches!(v["type"].as_str(), Some("user" | "assistant")) {
            continue;
        }
        if v["type"] == "user" && let Some(user) = typed(&v) {
            turns.push(PastTurn { user, events: Vec::new() });
            continue;
        }
        if let Some(turn) = turns.last_mut() {
            turn.events.extend(driver::claude_blocks(&v));
        }
    }
    let from = turns.len().saturating_sub(TURNS_MAX);
    turns.split_off(from)
}

/// `chat_transcript` — the newest turns of session `session`; empty when this computer has no transcript of it
/// (another agent's session, or one begun elsewhere). Read only.
#[tauri::command]
pub(super) async fn chat_transcript(session: String) -> Result<Vec<PastTurn>, ChatError> {
    tokio::task::spawn_blocking(move || {
        let Some(path) = transcript_of(&session) else { return Ok(Vec::new()) };
        let bytes = std::fs::read(path).map_err(|e| ChatError::Carry(e.to_string()))?;
        Ok(parse(&String::from_utf8_lossy(&bytes)))
    })
    .await
    .map_err(|e| ChatError::Carry(e.to_string()))?
}

#[cfg(test)]
#[path = "transcript_test.rs"]
mod tests;
