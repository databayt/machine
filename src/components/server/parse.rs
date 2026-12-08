use serde_json::Value;

use super::types::{DisplayMinutes, RunnerStatus, ServerStatus, Wants};
use crate::settings::SERVER_MINUTES;

/// The last line of the output that is a JSON object (anything printed before it is noise).
fn json_object(out: &str) -> Option<Value> {
    out.lines()
        .rev()
        .map(str::trim)
        .filter(|l| l.starts_with('{'))
        .find_map(|l| serde_json::from_str::<Value>(l).ok().filter(Value::is_object))
        .or_else(|| serde_json::from_str::<Value>(out.trim()).ok().filter(Value::is_object))
}

fn whole(v: &Value) -> Option<u32> {
    v.as_u64().and_then(|n| u32::try_from(n).ok())
}

/// Reads `status --json` leniently: unknown keys are ignored, a wrong type reads as the safe value.
#[must_use]
pub fn parse_status(os: &str, out: &str) -> ServerStatus {
    let Some(v) = json_object(out) else {
        return ServerStatus::unsupported(os, Some("the status answer could not be read".to_owned()));
    };
    let flag = |key: &str| v.get(key).and_then(Value::as_bool).unwrap_or(false);
    let supported = flag("supported");
    let minutes = |key: &str| v.get("display_minutes").and_then(|d| d.get(key)).and_then(whole);
    let wants = v.get("wants");
    ServerStatus {
        os: v.get("os").and_then(Value::as_str).map_or_else(|| os.to_owned(), str::to_owned),
        supported,
        // Not supported means nothing is claimed as applied.
        applied: supported && flag("applied"),
        display_minutes: DisplayMinutes { mains: minutes("mains"), battery: minutes("battery") },
        lock_message: flag("lock_message"),
        presence: flag("presence"),
        saved_before: flag("saved_before"),
        power: v.get("power").and_then(Value::as_str).unwrap_or_default().to_owned(),
        percent: v.get("percent").and_then(whole),
        wants: Wants {
            minutes: wants.and_then(|w| w.get("minutes")).and_then(whole).filter(|m| SERVER_MINUTES.contains(m)).unwrap_or(10),
            message: wants.and_then(|w| w.get("message")).and_then(Value::as_bool).unwrap_or(false),
        },
        // A script that does not say whether it can set a note is taken to be able to.
        can_message: v.get("can_message").and_then(Value::as_bool).unwrap_or(true),
        error: None,
    }
}

/// Reads the runner's `status --json`. Not an object with boolean installed and loaded = unavailable.
#[must_use]
pub fn parse_runner(out: &str) -> RunnerStatus {
    let Some(v) = json_object(out) else {
        return RunnerStatus::unavailable(None);
    };
    let (Some(installed), Some(loaded)) = (v.get("installed").and_then(Value::as_bool), v.get("loaded").and_then(Value::as_bool)) else {
        return RunnerStatus::unavailable(None);
    };
    RunnerStatus {
        available: true,
        supported: v.get("supported").and_then(Value::as_bool).unwrap_or(false),
        installed,
        loaded,
        label: v.get("label").and_then(Value::as_str).map(str::to_owned),
        interval: v.get("interval").and_then(whole),
        error: None,
    }
}
