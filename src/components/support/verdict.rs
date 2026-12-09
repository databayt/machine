//! What a send preview and a fix dry run allow, worked out where they are made. Moved from the page (`pure.ts`'s
//! `previewVerdict` and `applyGate`); `verdict.fixture.json` holds what the page answered for each case.

use serde::Serialize;
use ts_rs::TS;

/// Reasons that can never pass by waiting: the draft or the school's setup must change first. Confirm is withheld for these.
const HARD_REASONS: [&str; 8] = ["no-school", "no-text-file", "no-reply-chat", "read-only-chat", "empty-text", "too-long", "unfilled-tag", "pin-like"];

/// What a preview allows. `ready` and `user-active` (a person sits at the Mac: normal) confirm with no warning; a reason that
/// can never pass withholds Confirm; any other reason lets the person approve, and the reply waits.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct PreviewVerdict {
    pub can_confirm: bool,
    /// The check's reason, when the screen should say something about it.
    pub reason: Option<String>,
    /// A reason to word as a warning (true) or as the quiet note it is (false).
    pub warn: bool,
}

#[must_use]
pub fn preview_verdict(ready: bool, reason: Option<&str>) -> PreviewVerdict {
    if ready {
        return PreviewVerdict { can_confirm: true, reason: None, warn: false };
    }
    let reason = reason.unwrap_or("other");
    let (can_confirm, warn) = match reason {
        "user-active" => (true, false),
        r if HARD_REASONS.contains(&r) => (false, true),
        _ => (true, true),
    };
    PreviewVerdict { can_confirm, reason: Some(reason.to_owned()), warn }
}

/// Why Apply is shut.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "lowercase")]
pub enum ApplyWhy {
    Refused,
    Window,
    Live,
}

/// May the dry run be applied now? Only with a plan hash, the window open and no class live; otherwise why not.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum ApplyGate {
    Open { hash: String },
    Shut { why: ApplyWhy },
}

#[must_use]
pub fn apply_gate(ok: bool, hash: Option<&str>, window_open: bool, live_classes: u32) -> ApplyGate {
    match hash.filter(|h| ok && !h.is_empty()) {
        None => ApplyGate::Shut { why: ApplyWhy::Refused },
        Some(_) if !window_open => ApplyGate::Shut { why: ApplyWhy::Window },
        Some(_) if live_classes > 0 => ApplyGate::Shut { why: ApplyWhy::Live },
        Some(h) => ApplyGate::Open { hash: h.to_owned() },
    }
}

#[cfg(test)]
#[path = "verdict_test.rs"]
mod tests;
