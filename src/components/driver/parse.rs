use serde_json::{Value, json};

use super::{
    DriverKind, Event,
    config::{COMMAND_MAX, SUMMARY_MAX},
};

/// Turns one line of a driver's JSON stream into zero or more events.
#[allow(clippy::too_many_lines)] // one arm per driver
#[must_use]
pub fn parse_line(kind: DriverKind, line: &str) -> Vec<Event> {
    let Ok(v) = serde_json::from_str::<Value>(line) else {
        return Vec::new();
    };
    let s = |v: &Value| v.as_str().map(str::to_owned);
    match kind {
        DriverKind::Claude | DriverKind::Free => match v["type"].as_str() {
            Some("system") if v["subtype"] == "init" => {
                let names = |key: &str, field: Option<&str>| -> Vec<String> {
                    v[key]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|x| match field {
                            Some(f) => s(&x[f]),
                            None => s(x),
                        })
                        .collect()
                };
                let mut out: Vec<Event> = s(&v["session_id"])
                    .map(|session| Event::Started { session })
                    .into_iter()
                    .collect();
                out.push(Event::Init {
                    model: s(&v["model"]),
                    tools: names("tools", None),
                    mcp: names("mcp_servers", Some("name")),
                });
                out
            }
            Some("assistant") => v["message"]["content"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|part| match part["type"].as_str() {
                    Some("text") => s(&part["text"]).map(|text| Event::Text { text }),
                    Some("tool_use") => s(&part["name"]).map(|name| Event::Tool {
                        name,
                        summary: tool_summary(&part["input"]),
                    }),
                    _ => None,
                })
                .collect(),
            Some("result") => {
                let mut out = usage_event(
                    v["usage"]["input_tokens"].as_u64(),
                    v["usage"]["output_tokens"].as_u64(),
                    v["total_cost_usd"].as_f64(),
                    v["num_turns"].as_u64(),
                    v["duration_ms"].as_u64(),
                );
                out.push(Event::Done {
                    session: s(&v["session_id"]),
                    ok: v["is_error"] == false,
                    result: s(&v["result"]),
                });
                out
            }
            _ => Vec::new(),
        },
        DriverKind::Codex => match v["type"].as_str() {
            Some("thread.started") => s(&v["thread_id"])
                .map(|session| Event::Started { session })
                .into_iter()
                .collect(),
            Some("item.completed") => match v["item"]["type"].as_str() {
                Some("agent_message") => s(&v["item"]["text"])
                    .map(|text| Event::Text { text })
                    .into_iter()
                    .collect(),
                Some("command_execution") => vec![Event::Tool {
                    name: "shell".into(),
                    summary: tool_summary(&json!({ "command": v["item"]["command"] })),
                }],
                Some(other) => vec![Event::Tool {
                    name: other.to_owned(),
                    summary: None,
                }],
                None => Vec::new(),
            },
            Some("turn.completed") => {
                let mut out = usage_event(
                    v["usage"]["input_tokens"].as_u64(),
                    v["usage"]["output_tokens"].as_u64(),
                    None,
                    None,
                    None,
                );
                out.push(Event::Done {
                    session: None,
                    ok: true,
                    result: None,
                });
                out
            }
            Some("error") => s(&v["message"])
                .map(|message| Event::Error { message })
                .into_iter()
                .collect(),
            _ => Vec::new(),
        },
        // agy stream-json: `{"event":"result","result":{conversation_id,status,response,error,..}}`.
        // Only the result line is verified against a real run (the account was ineligible, so
        // the captured fixture is the ERROR form); other event names are ignored until seen.
        DriverKind::Agy => {
            if v["event"] != "result" {
                return Vec::new();
            }
            let r = &v["result"];
            let failed = r["status"] == "ERROR" || r["error"].as_str().is_some_and(|e| !e.is_empty());
            if failed {
                let message = s(&r["error"]).unwrap_or_else(|| "agy failed".into());
                return vec![Event::Error { message }];
            }
            let session = s(&r["conversation_id"]).filter(|c| !c.is_empty());
            let mut out = Vec::new();
            if let Some(text) = s(&r["response"]).filter(|t| !t.is_empty()) {
                out.push(Event::Text { text: text.clone() });
            }
            out.push(Event::Done { session, ok: true, result: s(&r["response"]) });
            out
        }
        // hermes prints plain text, not JSON: `hermes_events` handles the whole stdout.
        // A web seat has no stream: `web::run_seat` emits the events itself.
        DriverKind::Hermes | DriverKind::Web | DriverKind::Native => Vec::new(),
        DriverKind::Opencode => match v["type"].as_str() {
            Some("error") => {
                let message = s(&v["error"]["data"]["message"])
                    .or_else(|| s(&v["error"]["name"]))
                    .unwrap_or_default();
                vec![Event::Error { message }]
            }
            Some("text") => s(&v["part"]["text"])
                .map(|text| Event::Text { text })
                .into_iter()
                .collect(),
            Some("tool_use") => s(&v["part"]["tool"])
                .map(|name| Event::Tool {
                    name,
                    summary: tool_summary(&v["part"]["state"]["input"]),
                })
                .into_iter()
                .collect(),
            // opencode closes a step with its token counts and cost.
            Some("step_finish") => usage_event(
                v["part"]["tokens"]["input"].as_u64(),
                v["part"]["tokens"]["output"].as_u64(),
                v["part"]["cost"].as_f64(),
                None,
                None,
            ),
            _ => Vec::new(),
        },
    }
}

/// One `usage` event, or none when the driver reported nothing at all.
fn usage_event(
    input_tokens: Option<u64>,
    output_tokens: Option<u64>,
    cost_usd: Option<f64>,
    turns: Option<u64>,
    ms: Option<u64>,
) -> Vec<Event> {
    if input_tokens.is_none() && output_tokens.is_none() && cost_usd.is_none() && turns.is_none() && ms.is_none() {
        return Vec::new();
    }
    vec![Event::Usage { input_tokens, output_tokens, cost_usd, turns, ms }]
}

/// A short, redacted argument of a tool call: the first of `file_path`, `path`, `command` (head),
/// `url`, `pattern`, `query` that is a non-empty string.
#[must_use]
pub fn tool_summary(input: &Value) -> Option<String> {
    let (key, raw) = ["file_path", "path", "command", "url", "pattern", "query"]
        .into_iter()
        .find_map(|k| input[k].as_str().filter(|v| !v.trim().is_empty()).map(|v| (k, v)))?;
    let flat = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    // Redact the whole text first, then cut: a cut can never split a secret into an unmatched half.
    let (clean, _) = crate::gate::redact::redact(&flat);
    let clean = crate::gate::redact::redact_summary(&clean);
    Some(clean.chars().take(if key == "command" { COMMAND_MAX } else { SUMMARY_MAX }).collect())
}

/// Hermes one-shot output is the final response as plain text with no events, so the whole
/// stdout becomes one text event followed by done.
#[must_use]
pub fn hermes_events(stdout: &str) -> Vec<Event> {
    let text = stdout.trim();
    let mut out = Vec::new();
    if !text.is_empty() {
        out.push(Event::Text { text: text.to_owned() });
    }
    out.push(Event::Done { session: None, ok: !text.is_empty(), result: (!text.is_empty()).then(|| text.to_owned()) });
    out
}
