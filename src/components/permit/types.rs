use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// One step a run wants to take, as the card shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "permit/types.ts")]
pub struct Ask {
    pub id: String,
    /// The chat's job: the card is drawn in that turn.
    pub job: String,
    pub tool: String,
    /// The short argument, as the tool's row shows it.
    pub summary: Option<String>,
    /// What would run or change, credential-redacted.
    pub detail: String,
    /// What "Always" would cover, in words; none when it cannot be offered.
    pub always: Option<String>,
    /// Claude's own questions (`AskUserQuestion`), as it asked them: the card is the question card.
    #[ts(type = "unknown")]
    pub questions: Option<serde_json::Value>,
    /// The plan Claude wants a yes for (`ExitPlanMode`), in Markdown.
    pub plan: Option<String>,
}

/// What the person did with an open question.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Reply {
    Step(Answer),
    /// Question text → the chosen label, or the person's own words.
    Answers(std::collections::BTreeMap<String, String>),
    /// Not this plan: what to change.
    Change(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "permit/types.ts")]
pub enum Answer {
    Allow,
    /// Allowed, and not asked again in this chat.
    Always,
    Deny,
}
