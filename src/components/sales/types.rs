use std::collections::BTreeMap;

use serde::Serialize;
use ts_rs::TS;

use super::{metrics::Metrics, out::OutToday};

#[derive(Debug, thiserror::Error)]
pub enum SalesError {
    #[error("{0}")]
    Bad(String),
    #[error("{0}")]
    Run(String),
}

impl Serialize for SalesError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

// ---------------------------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------------------------

/// One thing to do today (a row of `today.json`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct TodayRow {
    /// One of [`KINDS`].
    pub kind: String,
    pub company_id: String,
    pub stage: String,
    pub why_en: String,
    pub why_ar: String,
    pub priority: f64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Today {
    pub as_of: Option<String>,
    /// Highest priority first, then by kind, then by company id.
    pub rows: Vec<TodayRow>,
    /// The payments among the rows, in the same order (the Due tab).
    pub due: Vec<TodayRow>,
    /// The schools standing at each step of the line (`talking`, `trial`, `paying`), one row per school.
    pub by_step: BTreeMap<String, Vec<TodayRow>>,
}

// ---------------------------------------------------------------------------------------------
// Wave
// ---------------------------------------------------------------------------------------------

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct WaveRow {
    pub company_id: String,
    pub lane: String,
    pub segment: String,
    pub variant_id: String,
    /// The first message went out (from the wave's ledger, or the Mac's push).
    pub sent: bool,
    /// The market of the segment (`gulf-B` is `gulf`), lower case.
    pub market: String,
}

/// The message a wave sends: one variant's body, as the sender will see it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub variant_id: String,
    pub lane: String,
    pub lang: String,
    /// The subject line of an email variant; empty for the other lanes.
    pub subject: String,
    pub body: String,
    /// The video the `{video}` link stands for (only on the CDN), when the body carries that blank.
    pub video: Option<PreviewVideo>,
}

/// The film behind a message's `{video}` blank.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct PreviewVideo {
    pub url: String,
    pub poster: Option<String>,
    pub seconds: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Approval {
    pub by: String,
    pub at: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Wave {
    pub wave: String,
    pub created_at: Option<String>,
    pub lane: String,
    pub size: u32,
    pub rows: Vec<WaveRow>,
    pub approved: Option<Approval>,
    /// The bodies of the variants the rows use (an empty list when the templates file is missing).
    pub previews: Vec<Preview>,
    /// "2" of `w2`, else the id as written.
    pub number: String,
    /// How many schools got their first message.
    pub sent: u32,
    /// Still to approve or to finish sending.
    pub open: bool,
}

// ---------------------------------------------------------------------------------------------
// State: what the loop wrote
// ---------------------------------------------------------------------------------------------

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct SalesState {
    pub today: Today,
    /// Every wave, oldest first: the app shows the ones still to approve or to send.
    pub waves: Vec<Wave>,
    pub metrics: Metrics,
    /// What goes out today, from kun's pushed state; `None` on the Mac's own files and for a kun that has none (see `sales_out`).
    pub out: Option<OutToday>,
}

// ---------------------------------------------------------------------------------------------
// Twenty: names, the pipeline, a phone at the click
// ---------------------------------------------------------------------------------------------

/// A company as the screen needs it: no phone, no email.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Company {
    pub id: String,
    pub name: String,
    pub stage: String,
    /// The CRM workspace member who owns the account (`accountOwnerId`); empty when nobody does. An id, never a contact detail.
    pub owner_id: String,
    /// That member's display name, from the workspace members list; empty when unknown.
    pub owner: String,
}

/// What an edit of a message did: the version that holds the text now, and the approved waves left on the old words.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub(super) struct Edited {
    pub variant_id: String,
    pub kept: Vec<String>,
}

/// What an approval printed: its exit was zero, or `sales_approve` would have failed.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
pub struct Approved {
    pub stdout: String,
}

/// What `log.ts` recorded.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Logged {
    pub wave: Option<String>,
    pub event: String,
    pub stage: Option<String>,
}

/// What `render.ts` answered for one school: not approved (no text), or the text of the wave's next touch.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Rendered {
    pub approved: bool,
    pub wave: Option<String>,
    pub lane: Option<String>,
    pub variant_id: Option<String>,
    pub touch: Option<u32>,
    pub text: Option<String>,
}

/// What opening `WhatsApp` did: whether the wave's text went in, and the wave and touch a "sent" is recorded against.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    pub with_text: bool,
    pub wave: Option<String>,
    pub touch: Option<u32>,
    /// Why the text is missing when rendering failed (the chat was still opened without it).
    pub render_error: Option<String>,
}

/// One school's personal parts as kun holds them: the line a person wrote, and its country's price.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub(super) struct OpeningNote {
    /// False when kun does not have the route yet; nothing else is then known.
    pub available: bool,
    pub line: String,
    /// The login of who wrote the line.
    pub by: String,
    /// The first message left: the line can no longer change.
    pub locked: bool,
    /// Empty when the school's country has no approved price.
    pub price_ar: String,
    pub price_en: String,
}

/// What saving a line did: the line as kun holds it, or `locked` when it was too late.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub(super) struct OpeningSaved {
    pub line: String,
    pub by: String,
    pub locked: bool,
}

/// A saved draft, read-only.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub wave: String,
    pub touch: u32,
    pub text: String,
}

/// A finished script: its exit status and what it printed.
pub(super) struct Ran {
    pub(super) ok: bool,
    pub(super) stdout: String,
    pub(super) stderr: String,
}

/// Who is signed in on this machine, and whether this is a teammate's laptop (the Mac that owns the files is not).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "sales/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Me {
    pub login: String,
    pub teammate: bool,
}
