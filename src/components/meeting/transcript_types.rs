//! What the transcript tells the page and what it keeps.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// One finished sentence of one person in the room.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "meeting/types.ts")]
pub(super) struct Line {
    /// The speaker's name as the room shows it.
    pub name: String,
    /// The participant identity the audio came from.
    pub track: String,
    pub text: String,
    /// The language the speech was heard in (`ar`, `en`, ...).
    pub lang: String,
    /// Milliseconds from the start to the moment the sentence arrived (after its pause and its decode).
    pub at_ms: u32,
}

/// Why a transcript ended by itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "meeting/types.ts")]
pub(super) enum StopWhy {
    /// It ran for two hours.
    Time,
    /// The lines filled what a note may hold.
    Size,
}

/// What the page hears while a transcript runs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case")]
#[ts(export, export_to = "meeting/types.ts")]
pub(super) enum TranscriptEvent {
    Line {
        line: Line,
    },
    /// The limit was reached: nothing more is added, and the page should stop and save.
    Stopped {
        why: StopWhy,
    },
    /// A speaker could not be added (the room has more voices than a transcript follows).
    Skipped {
        track: String,
        name: String,
    },
    /// A piece could not be decoded.
    Error {
        msg: String,
    },
}

/// The note's text with the transcript added, and how many lines fitted.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "meeting/types.ts")]
pub(super) struct Appended {
    pub body: String,
    pub kept: u32,
    pub total: u32,
}
