use serde::{Deserialize, Serialize};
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

/// A permission the person turns on in System Settings.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "dive/types.ts")]
pub enum Pane {
    Accessibility,
    Screen,
    /// Input Monitoring: Kun hears Esc and the talk key.
    Input,
    Microphone,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "dive/types.ts")]
pub struct Grant {
    pub pane: Pane,
    /// `None`: the system cannot be asked without asking the person.
    pub granted: Option<bool>,
}

/// One request in the activity log: its last word.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "dive/types.ts")]
pub struct LogLine {
    pub request: u32,
    pub phase: Phase,
    pub text: String,
    /// Milliseconds since 1970.
    #[ts(type = "number")]
    pub at: u64,
}

/// The Computer page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "dive/types.ts")]
pub struct DiveStatus {
    /// The switch may be used in this build.
    pub available: bool,
    pub on: bool,
    /// A request can start now: on, and where Kun needs to hear Esc, it does.
    pub ready: bool,
    /// `fn`, or `None` where this system has no talk key yet.
    pub talk_key: Option<String>,
    pub grants: Vec<Grant>,
    /// The apps the person let Kun use since it started, by name.
    pub apps: Vec<String>,
    pub planner: Planner,
    /// The planners installed on this computer.
    pub planners: Vec<Planner>,
    /// Newest first.
    pub log: Vec<LogLine>,
}

/// Who plans. Claude is the default; `ChatGPT` only when the person chooses it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "dive/types.ts")]
pub enum Planner {
    #[default]
    Claude,
    Chatgpt,
}
