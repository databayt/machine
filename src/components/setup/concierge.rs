//! concierge — what Rust owns of Setup's "Your turn" card: which task pages a step may open, which address
//! it may hand to the system, what a task page said, and which provider a key task's key belongs to. The
//! pages themselves are the web feature's (`web::open_task` and friends); the commands are in `mod.rs`.
//!
//! JavaScript never names an address: it names a step, and the address comes from kun's catalog. A key a
//! sign-in page hands over goes straight to the credential store and is never returned or logged.

use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

use super::model::{Step, StepKind};

/// The five states a task page reports (`CONTRACT.md` section 5), plus `loading` before its adapter is there.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export, export_to = "setup/types.ts")]
pub enum TaskState {
    Loading,
    NeedsInput,
    YourTurn,
    Done,
    Error,
}

/// What a poll of a task page found.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "setup/types.ts")]
pub struct TaskStatus {
    pub state: TaskState,
    /// The one line the adapter wants the person to read (never a key).
    pub detail: String,
    /// A key task finished and its key is in the credential store.
    pub stored: bool,
}

impl TaskStatus {
    pub(super) fn new(state: TaskState, detail: impl Into<String>) -> Self {
        Self { state, detail: detail.into(), stored: false }
    }
}

/// The task page's state out of the adapter's `{state, detail}`; anything unknown is `loading`.
#[must_use]
pub(super) fn state_of(v: &Value) -> TaskStatus {
    let state = match v.get("state").and_then(Value::as_str) {
        Some("needs-input") => TaskState::NeedsInput,
        Some("your-turn") => TaskState::YourTurn,
        Some("done") => TaskState::Done,
        Some("error") => TaskState::Error,
        _ => TaskState::Loading,
    };
    let detail = v.get("detail").and_then(Value::as_str).unwrap_or_default();
    TaskStatus::new(state, detail.chars().take(200).collect::<String>())
}

/// The provider a key task fills (`<provider>-key`), by its id in kun's `providers.json`.
#[must_use]
pub(super) fn key_provider(task: &str) -> Option<&'static str> {
    match task {
        "openrouter-key" => Some("openrouter"),
        "nvidia-key" => Some("nvidia"),
        "aistudio-key" => Some("gemini"),
        _ => None,
    }
}

/// The tasks a step may open: its own `task`/`tasks`, and its fallback's.
#[must_use]
pub(super) fn step_tasks(step: &Step) -> Vec<&str> {
    let mut out: Vec<&str> = step.task.iter().map(String::as_str).chain(step.tasks.iter().map(String::as_str)).collect();
    if let Some(f) = &step.fallback {
        out.extend(f.task.iter().map(String::as_str).chain(f.tasks.iter().map(String::as_str)));
    }
    out
}

/// The id a plain page (a step with a `url` and no task) is opened under: `p-` and the step id with dots as
/// dashes, 32 characters at most, so it is a valid task id and names its webview.
#[must_use]
pub(super) fn page_task_id(step_id: &str) -> String {
    let id: String = format!("p-{}", step_id.replace('.', "-")).to_ascii_lowercase().chars().take(32).collect();
    id.trim_end_matches('-').to_owned()
}

/// A plain page for a step with no adapter: its own `url`, else its fallback's.
#[must_use]
pub(super) fn step_url(step: &Step) -> Option<&str> {
    step.url.as_deref().or_else(|| step.fallback.as_ref().and_then(|f| f.url.as_deref()))
}

/// The address the step's `deeplink` (else `url`) may open outside the app: https, or an OS settings address.
/// `kun://` is the app's own route and never leaves it.
#[must_use]
pub(super) fn open_target(step: &Step) -> Option<&str> {
    let t = step
        .deeplink
        .as_deref()
        .or(step.url.as_deref())
        .or_else(|| step.fallback.as_ref().and_then(|f| f.deeplink.as_deref().or(f.url.as_deref())))?;
    allowed_target(t).then_some(t)
}

/// https pages, `x-apple.systempreferences:…` and `ms-settings:…`; no spaces or control characters.
#[must_use]
pub(super) fn allowed_target(t: &str) -> bool {
    t.len() <= 600
        && !t.chars().any(|c| c.is_control() || c == ' ')
        && (t.starts_with("https://") || t.starts_with("x-apple.systempreferences:") || t.starts_with("ms-settings:"))
}

/// Whether the step is one a person finishes (so a card may open its pages).
#[must_use]
pub(super) fn is_person_step(step: &Step) -> bool {
    matches!(step.kind, Some(StepKind::Page | StepKind::Request | StepKind::Person))
        || step.fallback.as_ref().is_some_and(|f| matches!(f.kind, StepKind::Page | StepKind::Request | StepKind::Person))
}

/// The address of `task`'s page in kun's `index.json` text; an empty or non-https address does not count.
#[must_use]
pub(super) fn index_url(index_text: &str, task: &str) -> Option<String> {
    crate::brainstorm::parse_task_index(index_text).ok()?.into_iter().find(|p| p.id == task).map(|p| p.url)
}

/// The script that asks the adapter for its key: a string, or null (no adapter, no `key`, nothing to give).
pub(super) const KEY_SCRIPT: &str = "(function () { try { var t = window.__kunTask; if (!t || typeof t.key !== 'function') return JSON.stringify(null); var k = t.key(); return JSON.stringify(typeof k === 'string' ? k : null); } catch (e) { return JSON.stringify(null); } })()";

/// One line for the person once a seat's config task is done: the plan and what was applied.
#[must_use]
pub(super) fn config_summary(d: &crate::brainstorm::seats::ConfigDetail) -> String {
    let applied: Vec<&str> = [("instructions", d.applied.instructions), ("memory", d.applied.memory), ("project", d.applied.project)]
        .into_iter()
        .filter_map(|(name, on)| on.then_some(name))
        .collect();
    let plan = d.plan.as_deref().unwrap_or("plan unknown");
    if applied.is_empty() { format!("{plan}: nothing applied") } else { format!("{plan}: applied {}", applied.join(", ")) }
}

#[cfg(test)]
#[path = "concierge_test.rs"]
mod tests;
