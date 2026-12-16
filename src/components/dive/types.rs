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

/// Where a request is now.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Update {
    pub(super) phase: Phase,
    /// What Kun does now, what it says, or how it ended.
    pub(super) text: String,
}

/// What the person is shown, every time it changes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "dive/types.ts")]
pub struct Notice {
    /// The number `dive_ask` gave. A request that was stopped may still say its last word after the next one began.
    pub request: u32,
    pub phase: Phase,
    /// What Kun does now, what it says, or how it ended.
    pub text: String,
}
