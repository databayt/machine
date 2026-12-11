//! The action markers a setup reply may end with: `[[do:fix:<step-id>]]`, `[[do:run]]`, `[[do:heal]]`,
//! `[[do:update-app]]`, `[[do:update-engine]]`, `[[do:doctor]]` and `[[do:open:<route>]]`.
//!
//! The model proposes, the person taps: nothing here runs anything. Each marker is checked against an allowlist (a fix names a
//! step the readiness catalog has, an open names one of the app's settings routes) and an unknown one is dropped. Every
//! marker, valid or not, is taken out of the text the person reads. At most three actions come back, each once.

use serde::Serialize;
use ts_rs::TS;

/// The most actions one reply offers.
pub(super) const MAX_ACTIONS: usize = 3;
const OPEN: &str = "[[do:";
/// A marker longer than this between its brackets is not one: it is left in the text as it is.
const MAX_BODY: usize = 100;
/// The app's settings pages, by their folder in `src/app/[lang]/` (`open:settings` opens `/<lang>/settings/`).
pub(super) const SETTINGS_ROUTES: [&str; 8] = ["settings", "setup", "health", "engine", "agents", "model", "accounts", "install"];

/// One thing a person may tap to do. Never run by the chat itself.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "kebab-case")]
#[ts(export, export_to = "chat/types.ts")]
pub(super) enum DoAction {
    /// Fix one readiness step.
    Fix { id: String },
    /// Run the whole setup.
    Run,
    /// Heal with the agent.
    Heal,
    /// Install the app update.
    UpdateApp,
    /// Update the kun checkout.
    UpdateEngine,
    /// Re-check the gate steps.
    Doctor,
    /// Open one of the settings pages.
    Open { route: String },
}

/// The reply with its markers taken out, and the actions that passed the allowlist.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "chat/types.ts")]
pub(super) struct DoMarkers {
    pub prose: String,
    pub actions: Vec<DoAction>,
}

/// One marker body (`fix:seat.chatgpt.login`) as an action, when it is on the allowlist.
fn action_of(body: &str, known_step: &dyn Fn(&str) -> bool) -> Option<DoAction> {
    let (name, arg) = match body.split_once(':') {
        Some((n, a)) => (n, Some(a)),
        None => (body, None),
    };
    match (name, arg) {
        ("fix", Some(id)) if known_step(id) => Some(DoAction::Fix { id: id.to_owned() }),
        ("open", Some(route)) if SETTINGS_ROUTES.contains(&route) => Some(DoAction::Open { route: route.to_owned() }),
        ("run", None) => Some(DoAction::Run),
        ("heal", None) => Some(DoAction::Heal),
        ("update-app", None) => Some(DoAction::UpdateApp),
        ("update-engine", None) => Some(DoAction::UpdateEngine),
        ("doctor", None) => Some(DoAction::Doctor),
        _ => None,
    }
}

/// Takes the markers out of `text` and returns them as allowlisted actions. `known_step` says whether a step id is in the
/// readiness catalog. Pure.
#[must_use]
pub(super) fn parse(text: &str, known_step: &dyn Fn(&str) -> bool) -> DoMarkers {
    let mut prose = String::with_capacity(text.len());
    let mut actions: Vec<DoAction> = Vec::new();
    let mut rest = text;
    while let Some(at) = rest.find(OPEN) {
        prose.push_str(&rest[..at]);
        let after = &rest[at + OPEN.len()..];
        // A marker is one line: the closing brackets come before any newline and within the length limit.
        let line_end = after.find('\n').unwrap_or(after.len());
        match after[..line_end].find("]]").filter(|end| *end <= MAX_BODY) {
            Some(end) => {
                let marker = action_of(after[..end].trim(), known_step);
                if let Some(a) = marker.filter(|a| !actions.contains(a)) && actions.len() < MAX_ACTIONS {
                    actions.push(a);
                }
                rest = &after[end + 2..];
            }
            // A marker cut off by the end of the reply is dropped with its text; anywhere else `[[do:` is only text.
            None if line_end == after.len() && after.len() <= MAX_BODY => rest = "",
            None => {
                prose.push_str(OPEN);
                rest = after;
            }
        }
    }
    prose.push_str(rest);
    DoMarkers { prose: tidy(&prose), actions }
}

/// What taking a marker out left behind: trailing spaces, blank-line runs and the end of the text.
fn tidy(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut blank = 0;
    for line in text.lines().map(str::trim_end) {
        blank = if line.is_empty() { blank + 1 } else { 0 };
        if blank <= 1 {
            out.push_str(line);
            out.push('\n');
        }
    }
    out.trim().to_owned()
}

/// The ids of the readiness catalog's steps that apply here (blocking: reads files), loaded only when the text holds a marker.
#[must_use]
pub(super) fn parse_here(text: &str) -> DoMarkers {
    if !text.contains(OPEN) {
        return DoMarkers { prose: text.to_owned(), actions: Vec::new() };
    }
    let ids = crate::setup::snapshot().step_ids;
    parse(text, &|id| ids.iter().any(|s| s == id))
}

#[cfg(test)]
#[path = "do_marker_test.rs"]
mod tests;
