use serde::Serialize;
use ts_rs::TS;

/// Where a request is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "dive/types.ts")]
pub enum Phase {
    Thinking,
    Acting,
    Done,
    /// The person stopped it.
    Stopped,
    /// The person said no to an action.
    Declined,
    Failed,
}

/// What the person is shown, every time it changes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "dive/types.ts")]
pub struct Update {
    pub phase: Phase,
    /// What Kun does now, what it says, or how it ended.
    pub text: String,
}
