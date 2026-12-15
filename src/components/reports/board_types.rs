use serde::Serialize;
use ts_rs::TS;

use super::state::Pause;

/// One report on the board, ready to draw.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "reports/types.ts", rename_all = "camelCase")]
pub struct BoardRow {
    /// The service ref, else `repo#number`: what the address and the list use.
    pub key: String,
    pub repo: String,
    pub number: Option<u32>,
    #[serde(rename = "ref")]
    #[ts(rename = "ref")]
    pub ref_id: Option<String>,
    pub title: String,
    pub url: Option<String>,
    /// `new`, `investigating`, `fixing`, `tonight`, `shipped`, `held`, `rejected` or `support`.
    pub stage: String,
    /// `P0` to `P3`.
    pub priority: String,
    pub reporters: u32,
    pub kind: String,
    /// `none`, `signal` or `reproduced`.
    pub proof: String,
    pub role: Option<String>,
    /// The school (tenant).
    pub school: Option<String>,
    pub page: Option<String>,
    pub created_at: Option<String>,
    /// One line, English and Arabic: the work file's, else the judge's.
    pub why_en: String,
    pub why_ar: String,
    /// `auto` or a login.
    pub decided_by: Option<String>,
    pub evidence: u32,
    pub commit: Option<String>,
    /// What the judge would do when its switch is off (shadow): `take`, `reject` or `support`. The row stays where it is.
    pub suggestion: Option<String>,
    /// A decision stands, so Undo makes sense.
    pub decided: bool,
    /// The night's batch has it or it shipped: Undo is refused.
    pub locked: bool,
    /// The computer (login) working on it, when the service says which.
    pub worker: Option<String>,
}

/// What `reports_board` answers.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "reports/types.ts")]
pub struct Board {
    pub paused: Option<Pause>,
    pub rows: Vec<BoardRow>,
    /// The loop is off (or this computer may not read reports): there is nothing to show.
    pub off: bool,
    /// Sources that could not be read, one line each.
    pub errors: Vec<String>,
    /// What this computer lacks to make fixes (`macos`, `sandbox`, `script` or `modules`); it judges all the same. `None`: it can fix.
    pub fix: Option<String>,
}

/// What a report's screen shows besides its row.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "reports/types.ts")]
pub struct Pair {
    /// `client`, `device`, `state`, `cameFrom`, `failedRequests`, `consoleErrors`, `digest`, `steps`, `expected`, `actual`.
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "reports/types.ts", rename_all = "camelCase")]
pub struct Evidence {
    pub n: u8,
    pub name: String,
    /// `image`, `audio`, `video` or `file` (a file is not opened from here).
    pub kind: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "reports/types.ts", rename_all = "camelCase")]
pub struct DecisionInfo {
    pub verdict: String,
    pub by: Option<String>,
    pub kind: Option<String>,
    pub confidence: Option<u8>,
    pub reason_en: String,
    pub reason_ar: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "reports/types.ts", rename_all = "camelCase")]
pub struct Detail {
    #[serde(rename = "ref")]
    #[ts(rename = "ref")]
    pub ref_id: String,
    pub words: String,
    pub meta: Vec<Pair>,
    pub decision: Option<DecisionInfo>,
    pub evidence: Vec<Evidence>,
    /// The fix's diff, from the work file.
    pub diff: Option<String>,
    pub files: Vec<String>,
    pub test: Option<String>,
}
