use serde::{Deserialize, Serialize};

use super::{config::{LIST_MAX, TEXT_MAX, WORD_MAX}, read::{Gate, TaskSpec}, slots::{Outcome, Pick}};

#[derive(Debug, thiserror::Error)]
pub enum IntentError {
    #[error("{0}")]
    Invalid(&'static str),
    #[error("{0}")]
    Io(String),
}

impl Serialize for IntentError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// What the page sends, the same for both commands (camelCase).
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Request {
    pub text: String,
    /// `typed` or `voice`; anything else is typed.
    pub source: String,
    pub selected_dept: String,
    pub repo: Option<String>,
    pub hidden: Vec<String>,
    /// `from→to` dictionary fixes the person undid.
    pub rejected: Vec<String>,
    pub attachments: Vec<String>,
    pub picks: Vec<Pick>,
    /// Slots the person passed over (Esc, or wrote on): not asked again, and not counted as filled.
    pub skipped: Vec<String>,
    pub refined: Option<String>,
    /// `front` when the front layer rewrote the text; anything else is the refine.
    pub rewritten_by: Option<String>,
    pub id: String,
}

impl Request {
    /// The inputs are re-checked here: the page's own checks are a convenience, not a gate.
    pub(super) fn check(&self) -> Result<(), IntentError> {
        let long = |v: &[String]| v.len() > LIST_MAX || v.iter().any(|s| s.len() > WORD_MAX);
        if self.text.len() > TEXT_MAX || self.refined.as_ref().is_some_and(|r| r.len() > TEXT_MAX) {
            return Err(IntentError::Invalid("the text is too long"));
        }
        if self.selected_dept.len() > WORD_MAX || self.id.len() > WORD_MAX || self.repo.as_ref().is_some_and(|r| r.len() > WORD_MAX) {
            return Err(IntentError::Invalid("a field is too long"));
        }
        if long(&self.hidden) || long(&self.rejected) || long(&self.attachments) || long(&self.skipped) {
            return Err(IntentError::Invalid("a list is too long"));
        }
        if self.picks.len() > 64 || self.picks.iter().any(|p| p.slot.len() > WORD_MAX || p.value.len() > WORD_MAX) {
            return Err(IntentError::Invalid("too many picks, or a pick is too long"));
        }
        Ok(())
    }
}

/// `options` asks the same as `read`, for one slot.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OptionsRequest {
    #[serde(flatten)]
    pub request: Request,
    pub slot: String,
}

/// The answer of `read`: the gate and the task as the page's, and what to ask next.
#[derive(Debug, Clone, Serialize)]
pub struct Reading {
    pub gate: Gate,
    pub task: TaskSpec,
    #[serde(flatten)]
    pub outcome: Outcome,
}
