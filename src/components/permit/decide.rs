//! What Claude Code is told: its question goes to the gate, and only the person's yes comes back as `allow`.

use serde_json::{Value, json};

use super::{
    config::{PLAN_TOOL, QUESTION_TOOL, READ_MAX, SHOWN_MAX, TOOL},
    gate::Gate,
    rule::trimmed,
};
use crate::computer::{Content, Response};

/// What Claude Code reads: the step as it asked for it, or a refusal. Anything that is not a clear yes is a refusal.
/// `after`: the mode an accepted plan goes on in.
pub(super) fn decision(response: &Response, input: &Value, after: Option<&str>) -> Value {
    let said = response.content.iter().find_map(|c| if let Content::Text { text } = c { serde_json::from_str::<Value>(text).ok() } else { None }).unwrap_or_default();
    if response.ok && said["allow"] == true {
        let mut input = input.clone();
        if let (Some(fields), Value::Object(answers)) = (input.as_object_mut(), &said["answers"]) {
            fields.insert("answers".into(), Value::Object(answers.clone()));
        }
        let mut yes = json!({ "behavior": "allow", "updatedInput": input });
        // An accepted plan: the rest of the turn runs in the chat's own mode, else Claude Code asks about every step.
        if let Some(mode) = after.filter(|_| said["plan"] == true) {
            yes["updatedPermissions"] = json!([{ "type": "setMode", "mode": mode, "destination": "session" }]);
        }
        return yes;
    }
    let why = said["why"].as_str().map(str::to_owned).or_else(|| response.error.as_ref().map(|e| e.message.clone())).unwrap_or_else(|| "Kun did not answer".into());
    json!({ "behavior": "deny", "message": why })
}

/// Asks about one step of the run that holds `token`. `after`: the mode an accepted plan goes on in.
pub(super) async fn ask(gate: Option<&Gate>, token: &str, tool: &str, input: &Value, after: Option<&str>) -> Value {
    let read = matches!(tool, QUESTION_TOOL | PLAN_TOOL);
    let (shown, cut) = trimmed(input, if read { READ_MAX } else { SHOWN_MAX });
    // Only a mode Kun itself can set.
    let after = after.filter(|m| ["auto", "acceptEdits", "bypassPermissions", "manual"].contains(m));
    let response = match gate {
        Some(gate) => gate.call(token, TOOL, &json!({ "tool_name": tool, "input": shown, "cut": cut })).await,
        None => Response { ok: false, content: Vec::new(), error: None },
    };
    decision(&response, input, after)
}
