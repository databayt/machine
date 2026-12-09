use serde::Serialize;
use ts_rs::TS;

use super::verdict::{ApplyGate, PreviewVerdict};

// ---------------------------------------------------------------------------------------------
// What the person sees of a send: the state in cases-meta.json
// ---------------------------------------------------------------------------------------------

/// One case's send state, from `cases-meta.json` (only a case with an approval or an unknown send has a row).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct SendMeta {
    pub case_id: String,
    /// A person approved the exact text; it goes out when the Mac is free.
    pub approved: bool,
    pub approved_at: Option<String>,
    /// `in-flight` while a send is pressing, else the reason it ended unknown (a fixed word).
    pub unknown: Option<String>,
    /// When that unknown/in-flight mark was written.
    pub unknown_at: Option<String>,
}

// ---------------------------------------------------------------------------------------------
// The preview and the approval
// ---------------------------------------------------------------------------------------------

/// What `loop.mjs send <case>` shows before anything is sent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct SendPreview {
    /// The exact text that will go out.
    pub text: String,
    /// The title of the chat it goes to (as `WhatsApp` names it); missing when the check could not find it.
    pub chat_title: Option<String>,
    /// Every check passed right now.
    pub ready: bool,
    /// Why a check refused: a word of [`CHECK_REASONS`]. `user-active` is normal while a person sits at the Mac.
    pub reason: Option<String>,
    /// sha-256 of the text; the approval is bound to it.
    pub hash: String,
    /// What the preview allows: whether Confirm is open, and how the reason reads.
    pub verdict: PreviewVerdict,
}

/// `{approved:true, expiresAt}` after an approval.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Approval {
    pub expires_at: Option<String>,
}

/// What one `outgoing` run did, as a word for the log.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outgoing {
    /// Nothing was approved.
    Idle,
    /// One reply went out (and was confirmed).
    Sent,
    /// The Mac is not free yet: the reply stays approved.
    Waiting,
    /// The send ended unknown: a person must look at the group.
    Unknown,
}

impl Outgoing {
    #[must_use]
    pub const fn word(self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Sent => "sent",
            Self::Waiting => "waiting",
            Self::Unknown => "unknown",
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Running: the same no-shell run as the rest of the desk, errors as words
// ---------------------------------------------------------------------------------------------
pub(super) struct Ran {
    pub(super) stdout: String,
    pub(super) stderr: String,
}

/// A fix the loop proposed, checked: a verb from the fixed list and only its own arguments, in order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Proposal {
    pub verb: &'static str,
    pub args: Vec<(&'static str, String)>,
}

/// Whether the fix is only looked at or really done.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FixMode<'a> {
    Dry,
    Apply(&'a str),
}

/// A person in a proposal, by the name this Mac has for the tag (the tag itself when it has none).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
pub struct FixPerson {
    /// `who`, `from` or `to`.
    pub arg: String,
    pub name: String,
}

/// What a proposed fix is, in words the screen can say. Never an id.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct FixView {
    pub verb: String,
    pub people: Vec<FixPerson>,
    /// The section's name (never its id).
    pub section_name: Option<String>,
    /// `all`, or the sections' names/ids as the playbook wrote them.
    pub sections: Option<String>,
    pub role: Option<String>,
}

/// Everything a fix command needs about a case: its school, the proposal, and the view of it.
pub(super) struct Loaded {
    pub(super) school: String,
    pub(super) proposal: Proposal,
    pub(super) view: FixView,
}

/// One count of a dry run (`timetables`, `students`, …).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
pub struct FixCount {
    pub name: String,
    pub n: u32,
}

/// The dry run (or a refusal of it): what would change, and whether it may run now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct FixDry {
    /// The dry run worked and has a plan hash to approve.
    pub ok: bool,
    /// A word of [`FIX_REFUSALS`] when it did not.
    pub refused: Option<String>,
    pub fix: FixView,
    pub counts: Vec<FixCount>,
    /// How many sections the grade has (a `place-student` fact), when it said.
    pub sections: Option<u32>,
    /// The school's quiet hours are over: production may be written.
    pub window_open: bool,
    /// Non-practice classes live right now.
    pub live_classes: u32,
    /// The plan's hash: `apply` is bound to exactly it.
    pub hash: Option<String>,
    /// May it be applied now, or why not.
    pub apply: ApplyGate,
}

/// The result of an apply.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct FixApplied {
    pub ok: bool,
    pub refused: Option<String>,
    /// `first-login`: the PIN is saved in the private folder on this Mac (never shown, never read by the app).
    pub pin_stored: bool,
}

/// What a `fix.mjs` JSON line says, reduced to what the screen needs.
#[derive(Debug, Clone, PartialEq, Eq)]
#[allow(clippy::struct_excessive_bools)] // one flag per key the script prints
pub struct FixLine {
    pub ok: bool,
    pub applied: bool,
    pub refused: Option<String>,
    pub counts: Vec<FixCount>,
    pub sections: Option<u32>,
    pub window_open: bool,
    pub live_classes: u32,
    pub hash: Option<String>,
    pub pin_stored: bool,
}
