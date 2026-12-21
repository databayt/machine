//! Claude Code's stream-json lines as events. The transcripts it keeps hold the same blocks, so `chat::transcript`
//! reads them through [`blocks`] too.

use serde_json::Value;

use super::edit::edit_of;
use super::{
    Event,
    config::{RESULT_MAX, RESULT_READ},
    parse::{tool_line, tool_summary, usage_event},
};

fn text_of(v: &Value) -> Option<String> {
    v.as_str().map(str::to_owned)
}

/// One line of the stream.
pub(super) fn events(v: &Value) -> Vec<Event> {
    match v["type"].as_str() {
        Some("system") if v["subtype"] == "init" => init(v),
        Some("stream_event") if v["parent_tool_use_id"].is_null() => {
            let delta = &v["event"]["delta"];
            (delta["type"] == "text_delta").then(|| text_of(&delta["text"])).flatten().map(|text| Event::Delta { text }).into_iter().collect()
        }
        Some("assistant" | "user") => blocks(v),
        Some("result") => {
            let mut out = usage_event(
                v["usage"]["input_tokens"].as_u64(),
                v["usage"]["output_tokens"].as_u64(),
                v["total_cost_usd"].as_f64(),
                v["num_turns"].as_u64(),
                v["duration_ms"].as_u64(),
            );
            if let Some(Event::Usage { context_pct, .. }) = out.first_mut() {
                *context_pct = context_of(v);
            }
            out.push(Event::Done { session: text_of(&v["session_id"]), ok: v["is_error"] == false, result: result_of(v) });
            out
        }
        _ => Vec::new(),
    }
}

/// What the run ended with. A run that failed in the middle has no `result` text: its reason is in `errors`, else in how the
/// CLI names the end (`error_during_execution`, `error_max_turns`). Pure.
fn result_of(v: &Value) -> Option<String> {
    let said = text_of(&v["result"]);
    if v["is_error"] == false || said.as_deref().is_some_and(|s| !s.trim().is_empty()) {
        return said;
    }
    let errors: Vec<&str> = v["errors"].as_array().into_iter().flatten().filter_map(Value::as_str).filter(|s| !s.trim().is_empty()).collect();
    if !errors.is_empty() {
        return Some(errors.join("; "));
    }
    let named = v["subtype"].as_str().filter(|s| !s.is_empty() && *s != "success");
    let status = v["api_error_status"].as_u64().map(|n| format!("API error {n}"));
    named.map(|s| s.replace('_', " ")).or(status)
}

/// How full the model's memory is, in percent: the last request of the run against the model's window. None when the CLI
/// does not say, or when it names several models and it is not clear which one talked. Pure.
fn context_of(v: &Value) -> Option<u8> {
    let last = v["usage"]["iterations"].as_array()?.last()?;
    let used: u64 = ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens"].iter().filter_map(|k| last[*k].as_u64()).sum();
    let read = v["usage"]["cache_read_input_tokens"].as_u64().unwrap_or(0);
    // A sub-agent's model is listed too; the one that talked read at least what the whole conversation read.
    let mut windows = v["modelUsage"].as_object()?.values().filter(|m| m["cacheReadInputTokens"].as_u64().unwrap_or(0) >= read).filter_map(|m| m["contextWindow"].as_u64());
    let window = windows.next().filter(|w| *w > 0)?;
    if windows.any(|w| w != window) {
        return None;
    }
    u8::try_from((used * 100 / window).min(100)).ok()
}

fn init(v: &Value) -> Vec<Event> {
    let names = |key: &str, field: Option<&str>| -> Vec<String> {
        v[key].as_array().into_iter().flatten().filter_map(|x| field.map_or_else(|| text_of(x), |f| text_of(&x[f]))).collect()
    };
    let mut out: Vec<Event> = text_of(&v["session_id"]).map(|session| Event::Started { session }).into_iter().collect();
    out.push(Event::Init { model: text_of(&v["model"]), tools: names("tools", None), mcp: names("mcp_servers", Some("name")) });
    out
}

/// The blocks of one `assistant` or `user` message: text, tool calls and tool results. A sub-agent's own words are its
/// report's business, not the answer's, so only its steps are kept.
pub(crate) fn blocks(v: &Value) -> Vec<Event> {
    let parent = text_of(&v["parent_tool_use_id"]);
    let mine = v["type"] == "assistant";
    v["message"]["content"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|part| match part["type"].as_str() {
            Some("text") if mine && parent.is_none() => text_of(&part["text"]).map(|text| Event::Text { text }),
            Some("tool_use") if mine => text_of(&part["name"]).map(|name| Event::Tool {
                id: text_of(&part["id"]),
                parent: parent.clone(),
                name,
                summary: tool_summary(&part["input"]),
                line: tool_line(&part["input"]),
            }),
            Some("tool_result") if !mine => {
                // The stream spells it with underscores, the transcript on disk without.
                let extra = if v["tool_use_result"].is_null() { &v["toolUseResult"] } else { &v["tool_use_result"] };
                result(part, extra)
            }
            _ => None,
        })
        .collect()
}

/// The result of one call. `extra` is what the CLI adds beside it: the patch of an edit, the line count of a read.
fn result(part: &Value, extra: &Value) -> Option<Event> {
    let id = text_of(&part["tool_use_id"])?;
    let ok = part["is_error"] != true;
    let edit = if ok { edit_of(extra).map(Box::new) } else { None };
    if ok && let Some(patch) = patch_of(extra) {
        let (preview, lines) = head(&patch);
        return Some(Event::ToolResult { id, ok, preview, lines, diff: true, edit });
    }
    // A read says how long the file part is; its text stays with the agent.
    if ok && let Some(n) = extra["file"]["numLines"].as_u64() {
        return Some(Event::ToolResult { id, ok, preview: String::new(), lines: u32::try_from(n).unwrap_or(u32::MAX), diff: false, edit: None });
    }
    let text = match &part["content"] {
        Value::String(s) => s.clone(),
        Value::Array(a) => a
            .iter()
            .map(|b| match b["type"].as_str() {
                Some("text") => b["text"].as_str().unwrap_or_default(),
                Some("image") => "[image]",
                _ => "",
            })
            .filter(|t| !t.is_empty())
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    };
    let text = text.trim().trim_start_matches("<tool_use_error>").trim_end_matches("</tool_use_error>");
    let (preview, lines) = head(text);
    Some(Event::ToolResult { id, ok, preview, lines, diff: false, edit })
}

/// A plain result as its event.
pub(crate) fn tool_result(id: String, ok: bool, text: &str) -> Event {
    let (preview, lines) = head(text);
    Event::ToolResult { id, ok, preview, lines, diff: false, edit: None }
}

/// The changed lines of an edit, its hunks one after the other.
fn patch_of(extra: &Value) -> Option<String> {
    let lines: Vec<&str> = extra["structuredPatch"].as_array()?.iter().flat_map(|h| h["lines"].as_array().into_iter().flatten()).filter_map(Value::as_str).collect();
    (!lines.is_empty()).then(|| lines.join("\n"))
}

/// The longest start of `text` within `max` bytes that ends on a character.
fn cut(text: &str, max: usize) -> &str {
    let mut end = text.len().min(max);
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    &text[..end]
}

/// The head of a result with its credentials taken out, and how many lines the whole of it has. Redacted before the
/// cut that the UI sees: a key cut in half would no longer look like one.
fn head(text: &str) -> (String, u32) {
    let lines = u32::try_from(text.lines().count()).unwrap_or(u32::MAX);
    let (clean, _) = crate::gate::redact::redact(cut(text, RESULT_READ));
    (cut(&clean, RESULT_MAX).trim_end().to_owned(), lines)
}

#[cfg(test)]
#[path = "parse_claude_test.rs"]
mod tests;
