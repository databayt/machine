use serde::Serialize;
use ts_rs::TS;

/// One thing that waits on the person. `kind` is one of `chat-question`, `chat-limit`, `issue-human`,
/// `issue-review`, `report-hold`; the page words it, so `title` and `source` are data only.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "needs/types.ts", rename_all = "camelCase")]
pub struct Need {
    pub id: String,
    pub kind: String,
    pub title: String,
    /// Where it came from: an agent target, `repo#number`.
    pub source: String,
    /// When it began waiting, in seconds since the epoch; 0 when unknown.
    #[ts(type = "number")]
    pub at: u64,
    /// The chat that holds it (`/?s=<id>`).
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub session: Option<String>,
    /// The page to open in the browser.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub url: Option<String>,
    /// `report-hold` only: the report's words (at most 240 characters, one line).
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub detail: Option<String>,
    /// `report-hold` only: the page path the report came from.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub page: Option<String>,
    /// `report-hold` only: the reporter's role.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub role: Option<String>,
    /// `report-hold` only: the judge's confidence, 0-10.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub score: Option<u32>,
    /// `report-hold` only: the judge's reason in English.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub reason: Option<String>,
    /// `report-hold` only: the same reason in Arabic.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub reason_ar: Option<String>,
}

/// What a source answers: its rows, and why it has none when it could not look.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "needs/types.ts")]
pub struct NeedsView {
    pub items: Vec<Need>,
    pub reason: Option<String>,
}
