use serde::Serialize;
use ts_rs::TS;

use super::{SalesError, crm::{check_id, check_stage, clean_phone}, parse::bad};

/// The one thing a record update changes (kun takes one per call).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Change {
    Stage(String),
    Owner(String),
    Phone(String),
}

impl Change {
    /// Exactly one of the three, each checked.
    ///
    /// # Errors
    /// When none or more than one is given, or the one given is not acceptable.
    pub fn of(stage: Option<&str>, owner_id: Option<&str>, phone: Option<&str>) -> Result<Self, SalesError> {
        match (stage, owner_id, phone) {
            (Some(s), None, None) => check_stage(s).map(|()| Self::Stage(s.to_owned())),
            (None, Some(o), None) => check_id(o).map(|()| Self::Owner(o.to_owned())),
            (None, None, Some(p)) => clean_phone(Some(p))?.map(Self::Phone).ok_or_else(|| bad("that is not a phone number")),
            _ => Err(bad("change one thing at a time")),
        }
    }

    /// The body field this change travels as.
    #[must_use]
    pub const fn field(&self) -> &'static str {
        match self {
            Self::Stage(_) => "stage",
            Self::Owner(_) => "ownerId",
            Self::Phone(_) => "phone",
        }
    }

    #[must_use]
    pub fn value(&self) -> &str {
        match self {
            Self::Stage(v) | Self::Owner(v) | Self::Phone(v) => v,
        }
    }
}

// ---------------------------------------------------------------------------------------------
// What kun answers
// ---------------------------------------------------------------------------------------------

/// A sentence in both languages (why a move asks for a yes).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct Why {
    pub en: String,
    pub ar: String,
}

/// One stage of the product's pipeline, in the server's order. `in_sub` says whether this sub shows it (the rest are only targets).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct CrmStage {
    pub id: String,
    pub in_sub: bool,
    /// Set when moving a record here needs a yes first (then it is sent again with `confirm`).
    pub why: Option<Why>,
}

/// A workspace member who can own a record.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct CrmMember {
    pub id: String,
    pub name: String,
}

/// One record as the board needs it: no phone, no email. `line` is one short non-contact detail (city, need, finding).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct CrmRecord {
    pub id: String,
    pub name: String,
    pub stage: String,
    pub owner_id: String,
    pub owner: String,
    pub line: String,
}

/// The board of one repo and sub.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct CrmList {
    pub can_add: bool,
    pub can_own: bool,
    pub stages: Vec<CrmStage>,
    pub members: Vec<CrmMember>,
    pub records: Vec<CrmRecord>,
    /// More records match than the 50 sent.
    pub more: bool,
}

/// A record a new one would duplicate.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct CrmMatch {
    pub id: String,
    pub name: String,
    pub stage: String,
}

/// What an add answered: created (`ok`, with the id), or refused as `duplicate` with the matches. A refusal is data.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct CrmAdded {
    pub ok: bool,
    pub id: Option<String>,
    pub reason: Option<String>,
    pub matches: Vec<CrmMatch>,
}

/// What an update answered: done, or `confirm` (with why) or `use_paid`. A refusal is data.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct CrmChanged {
    pub ok: bool,
    pub reason: Option<String>,
    pub why: Option<Why>,
}

/// One team job as the Mac last pushed it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct TeamJob {
    pub key: String,
    /// `ok`, `warn`, `red`, `stale`, `paused`, `running` or `unknown` (the same words as the Jobs page).
    pub state: String,
    pub paused: bool,
    pub last_ok: Option<String>,
    pub next: Option<String>,
    /// A subset of `run`, `pause`, `resume`: what this row allows.
    pub actions: Vec<String>,
    /// The tail of the job's log, already masked on the Mac (machine#138); absent when the job has none.
    pub log: Option<TeamJobLog>,
}

/// The last lines of one job's log, as the Mac pushed them (at most 40 lines of 200 characters).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct TeamJobLog {
    pub path: String,
    pub at: String,
    pub lines: Vec<String>,
}

/// A request waiting for the Mac (`id` is kun's; `by` is a login).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct JobRequest {
    pub id: String,
    pub key: String,
    pub verb: String,
    pub by: String,
    pub at: String,
}

/// The team's jobs and the requests still waiting.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct TeamJobs {
    pub jobs: Vec<TeamJob>,
    pub pushed_at: Option<String>,
    pub pending: Vec<JobRequest>,
}
