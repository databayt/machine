//! support/auto — «يجاوب لوحده»: whether the loop answers the school group by itself. The switch lives in kun
//! (`~/.claude/state/support/auto.json`); the app only runs `loop.mjs auto-switch on|off|status` and shows the one JSON line.

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::{SupportError, parse::parse_json};

/// What `auto-switch` answers: the switch, whether the pack allows live sending, and the mode that results.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub(super) struct AutoStatus {
    pub on: bool,
    pub enabled: bool,
    /// `live` (it sends) or `shadow` (it decides and traces, sends nothing).
    pub mode: String,
}

/// `loop.mjs auto-switch <on|off|status>`.
///
/// # Errors
/// On any word but `on`, `off` or `status`.
pub(super) fn auto_switch_args(action: &str) -> Result<Vec<String>, SupportError> {
    if !matches!(action, "on" | "off" | "status") {
        return Err(SupportError::Bad("bad-input".to_owned()));
    }
    Ok(vec!["auto-switch".to_owned(), action.to_owned()])
}

/// The answer line; `None` for anything that is not one. A mode that is not `live` reads as `shadow`, and `live` needs both the
/// switch and the pack, so a line that says live while either is off is read as shadow (nothing is shown as sending when it is not).
#[must_use]
pub(super) fn parse_auto(line: &str) -> Option<AutoStatus> {
    let v = parse_json(line)?;
    let on = v.get("on")?.as_bool()?;
    let enabled = v.get("enabled").and_then(Value::as_bool).unwrap_or(false);
    let sends = on && enabled && v.get("mode").and_then(Value::as_str) == Some("live");
    Some(AutoStatus { on, enabled, mode: if sends { "live" } else { "shadow" }.to_owned() })
}
