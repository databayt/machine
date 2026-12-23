//! What `prepare` is handed and what it answers (the page's `PrepareInput` and `Prepared`, gate/types.ts).
//!
//! The input ignores any field it does not know, and every field may be absent. The answer is hand-written on the page
//! too (not ts-rs): `prepare_test.rs` pins the shape the page reads.

use serde::{Deserialize, Serialize};

use super::{lanes::{IntentLane, LaneScore}, ledger::Line, signals::Signals, types::GatePack};
use crate::{
    front::stage::{AskSpec, Note, Replies, SourceInfo},
    intent::{read::{Gate, TaskSpec}, slots::Pick},
};

/// What the reader of a refine answered: its raw text (None when it failed or was refused) and how long it took.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct RefineReply {
    pub text: Option<String>,
    pub ms: u64,
}

/// What the page asked on the way, handed back with the same input.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Answers {
    pub front: Option<Replies>,
    pub refine: Option<RefineReply>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
#[allow(clippy::struct_excessive_bools)] // one independent fact of the send each, as the page sends them
pub struct PrepareInput {
    pub raw: String,
    /// `typed` or `voice`.
    pub source: String,
    pub selected_dept: String,
    pub repo: Option<String>,
    /// Autocorrects the person undid this session: the gate must not redo them at send.
    pub rejected: Vec<String>,
    pub lang: String,
    pub hidden: Vec<String>,
    pub picks: Vec<Pick>,
    /// `full`: a new chat's first message. `record`: a reply, a filled formula or anything already shaped.
    pub mode: String,
    pub route: Option<String>,
    /// The ledger id, made by the page so that every step of one send names the same prompt.
    pub id: String,
    /// Who reads a first message, when the page chose one.
    pub front: Option<SourceInfo>,
    /// A private chat is never offered the split card.
    pub private: bool,
    /// The page can run the refine (a model): a loose text asks for it.
    pub refine: bool,
    /// The person (or an option they tapped) chose the route: an intent lane leaves it.
    pub route_picked: bool,
    /// Nothing is written, asked or refined: the docs show what the gate makes of a sentence.
    pub preview: bool,
    /// What the controls beside the words say.
    pub signals: Signals,
    /// One request: an unmatched message goes in the standard form too (`standard.rs`), never as bare words and notes.
    pub standard: bool,
    pub replies: Answers,
}

/// What the front layer did for one send.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum FrontOut {
    Run { note: Option<Note> },
    Answer { reply: String, note: Note },
    Split { note: Note },
}

/// Whole milliseconds per step; `refine` only when it ran.
#[derive(Debug, Clone, Default, Serialize)]
pub struct StagesOut {
    pub load: u64,
    pub gate: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refine: Option<u64>,
    pub enhance: u64,
    /// The ledger write (it is not on the ledger line itself).
    pub record: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Prepared {
    pub gate: Gate,
    /// What the agent is asked. The person's bubble keeps `gate.raw`.
    pub prompt: String,
    /// The department to run in when the gate picked one other than the selected one.
    pub department: Option<String>,
    /// The route id to run on (full mode), else null: the caller's route stands.
    pub route: Option<String>,
    pub plan: bool,
    pub pack: Option<GatePack>,
    /// The ledger id, or empty when the ledger could not be written.
    pub id: String,
    pub line: Option<Line>,
    pub refined: bool,
    pub task: TaskSpec,
    pub front: FrontOut,
    pub stages: StagesOut,
    /// The intent lane of a first message and the ones it may be changed to; None when unsure or there is no table.
    pub intent_lane: Option<IntentLane>,
    /// What the person's words gave each lane, the numbers the lane was decided by; empty when they were not scored. It stays here.
    pub lane_scores: Vec<LaneScore>,
    /// The details the first reading found filled; None when nothing could be read.
    pub filled: Option<Vec<String>>,
}

/// One step of a send: done, or what the page must ask before the next call (with the same input and the answers so far).
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Step {
    Done { prepared: Box<Prepared> },
    /// Ask the front layer's reader (decide, and brief when wanted).
    Front { ask: AskSpec },
    /// Run the refine on this text in this department.
    Refine { text: String, dept: String },
}
