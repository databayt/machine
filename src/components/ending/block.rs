//! The `kun-ending` block an agent may close with: what is still open and the next step. Untrusted text, and never proof.

use serde_json::Value;

use super::config::{BLOCK, MAX_LINE, MAX_OPEN};

/// What the agent says is left.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(super) struct Said {
    pub(super) open: Vec<String>,
    pub(super) next: Option<String>,
}

/// One clean line: control characters and runs of space gone, credentials taken out, cut to [`MAX_LINE`].
pub(super) fn clean(text: &str) -> Option<String> {
    let flat = text.split(|c: char| c.is_control() || c.is_whitespace()).filter(|w| !w.is_empty()).collect::<Vec<_>>().join(" ");
    let (safe, _) = crate::gate::redact::redact(&flat);
    let cut: String = safe.chars().take(MAX_LINE).collect();
    (!cut.is_empty()).then_some(cut)
}

/// The last `kun-ending` block of an answer. A block that is not JSON, or is still being written, says nothing. Pure.
pub(super) fn said(answer: &str) -> Said {
    let fence = format!("```{BLOCK}");
    let Some(at) = answer.rfind(&fence) else { return Said::default() };
    let Some((body, _)) = answer[at + fence.len()..].split_once("```") else { return Said::default() };
    let Ok(v) = serde_json::from_str::<Value>(body) else { return Said::default() };
    let open = v["open"].as_array().into_iter().flatten().filter_map(Value::as_str).filter_map(clean).take(MAX_OPEN).collect();
    Said { open, next: v["next"].as_str().and_then(clean) }
}
