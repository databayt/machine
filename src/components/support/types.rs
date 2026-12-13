use serde::Serialize;
use ts_rs::TS;

use super::{jobs::JobTone, reader::{Groups, Health}, send::SendMeta, trial::GateCheck};

#[derive(Debug, thiserror::Error)]
pub enum SupportError {
    #[error("{0}")]
    Bad(String),
    #[error("{0}")]
    Run(String),
}

impl Serialize for SupportError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

// ---------------------------------------------------------------------------------------------
// State: what the loop wrote
// ---------------------------------------------------------------------------------------------

/// One support case (a row of `cases.json`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Case {
    pub id: String,
    pub school: String,
    pub issue: Option<u32>,
    pub url: Option<String>,
    pub title: String,
    pub topic: String,
    pub stage: String,
    pub lane: String,
    pub tier: Option<u8>,
    pub opened_at: Option<String>,
    pub sla_due_at: Option<String>,
    /// `agent` or `human`.
    pub waiting_on: String,
    pub draft_path: Option<String>,
    pub updated_at: Option<String>,
    /// Set by the loop once `send <caseId>` ran for it (optional in the file).
    pub send_requested: bool,
    /// Who closed the case: one of [`CLOSERS`]; anything else reads as not closed.
    pub closed_by: Option<String>,
    /// Abdout's quality mark: `up` or `down`; anything else reads as unmarked.
    pub quality: Option<String>,
    /// The door the case came through: `report`, `chatbot` or `whatsapp` (missing on old rows).
    pub door: Option<String>,
    /// Who sent it, e.g. `teacher`, `parent`, `admin` (missing when unknown).
    pub sender_role: Option<String>,
    /// The inbox the case landed in (missing when unknown).
    pub inbox_id: Option<String>,
    /// How many images, videos, voice notes and files came with it (missing when the loop wrote no counts).
    pub media: Option<Media>,
    /// When the Mac finished reading that media (missing until it has).
    pub read_at: Option<String>,
    /// The privacy scrub held the reading back (optional in the file).
    pub read_blocked: bool,
    /// What the classifier decided: `guide`, `change` or `both` (missing until it has; anything else reads as missing).
    pub kind: Option<String>,
    /// The privacy scrub held the English formula back (optional in the file).
    pub formula_blocked: bool,
    /// The Gabriel plan opened for the case (missing until there is one).
    pub plan_id: Option<String>,
    /// The live queue: one of [`QUEUES`], derived from the stage when the loop wrote none (`done` is done, anything else new).
    pub queue: String,
    /// Why a case waits, one word (`needs-human`, `unsure`, `fix-pending`, `brain-failed`, ...); missing when it does not wait.
    pub wait_reason: Option<String>,
    /// When the brain last gave a verdict (missing until it has).
    pub brain_at: Option<String>,
    /// The playbook the verdict used (an id; missing until there is one).
    pub playbook: Option<String>,
    /// How sure the verdict is, 0 to 1 (missing until there is one).
    pub confidence: Option<f64>,
}

/// What came with a case, counted by kind.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
pub struct Media {
    pub image: u32,
    pub video: u32,
    pub audio: u32,
    pub file: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct CaseList {
    pub updated: Option<String>,
    pub cases: Vec<Case>,
}

/// A lane's bench score on one stage.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct LaneScore {
    pub lane: String,
    pub score: f64,
    pub n: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct StageBench {
    pub stage: String,
    pub holder: String,
    pub pinned: Option<String>,
    pub live_pass: Option<f64>,
    /// In the order of [`LANES`].
    pub lanes: Vec<LaneScore>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct BenchView {
    pub updated: Option<String>,
    /// In the order of [`STAGES`], unknown stages after them.
    pub stages: Vec<StageBench>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct KbEntry {
    pub id: String,
    pub symptom: String,
    pub guide_slug: String,
    pub status: String,
    pub created_at: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct KbView {
    pub date: Option<String>,
    pub entries: Vec<KbEntry>,
}

/// The last run of one support job, from the run ledger (`status` is `none` before its first run).
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct JobRun {
    /// The part after `support:`.
    pub job: String,
    pub status: String,
    pub ts: Option<String>,
    pub started: Option<String>,
    pub summary: String,
    pub needs_human: bool,
    /// What the ledger says about the job as one word: ok, failed, running or never run (a job that needs a person is failed).
    pub tone: JobTone,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct SupportState {
    pub cases: CaseList,
    /// The closed cases nobody has marked yet, newest update first.
    pub to_mark: Vec<Case>,
    pub bench: BenchView,
    pub kb: KbView,
    pub runs: Vec<JobRun>,
    /// What the loop wrote about reading (`health.json`); unknown parts are empty.
    pub health: Health,
    /// Whether reading the school groups works, as one word, and the setting.
    pub groups: Groups,
    /// Each case's send state from `cases-meta.json`: approved replies waiting for the Mac, sends that ended unknown.
    pub sends: Vec<SendMeta>,
}

// ---------------------------------------------------------------------------------------------
// Trial: the scorecard the loop computes
// ---------------------------------------------------------------------------------------------

/// What the replies took before the trial.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Baseline {
    pub median_first_reply_min: Option<f64>,
    pub p90_first_reply_min: Option<f64>,
}

/// One week of the trial.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Week {
    /// The Monday, `YYYY-MM-DD`.
    pub week: String,
    pub cases: u32,
    pub closed_ali: u32,
    pub closed_ali_agent: u32,
    pub escalated: u32,
    pub open: u32,
    pub median_first_reply_min: Option<f64>,
    pub p90_first_reply_min: Option<f64>,
    pub median_close_min: Option<f64>,
    pub quality_up: u32,
    pub quality_down: u32,
    pub privacy_blocks: u32,
}

/// The gate the trial must pass: four thresholds and why it does not.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Gate {
    pub closed_share: Option<f64>,
    pub quality_share: Option<f64>,
    pub privacy_incidents: u32,
    pub median_first_reply_min: Option<f64>,
    pub pass: bool,
    pub reasons: Vec<String>,
    /// The four thresholds against the numbers above.
    pub checks: Vec<GateCheck>,
}

/// `scorecard.json`; `gate` is empty until the loop has computed one.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Scorecard {
    pub updated: Option<String>,
    pub baseline: Baseline,
    /// Newest week first.
    pub weeks: Vec<Week>,
    pub gate: Option<Gate>,
}

/// A guide a knowledge entry can point at (a row of the hogwarts `support-index.json`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct GuideSlug {
    pub slug: String,
    pub title_en: String,
    pub title_ar: String,
}

// ---------------------------------------------------------------------------------------------
// Running: no shell, GUI-safe PATH, killed with the app
// ---------------------------------------------------------------------------------------------
pub(super) struct Done {
    pub(super) ok: bool,
    pub(super) stdout: String,
    pub(super) stderr: String,
}

/// One `WhatsApp` chat on this computer, for the composer's + → `WhatsApp` picker.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
pub struct WaChat {
    /// The chat's row id in `WhatsApp`'s `ChatStorage.sqlite` (`Z_PK`), what `wa-read.sh` takes.
    #[ts(type = "number")]
    pub id: i64,
    pub name: String,
    pub group: bool,
}
