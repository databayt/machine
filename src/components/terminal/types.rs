use serde::Serialize;
use ts_rs::TS;

/// One launcher the picker can start.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "terminal/types.ts")]
pub struct TerminalLane {
    pub id: String,
    pub name: String,
    /// The program is on this computer.
    pub installed: bool,
    /// It takes an opening prompt, so it can start by reading a carried-over conversation.
    pub seed: bool,
}

/// One session as the views see it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "terminal/types.ts")]
pub struct SessionInfo {
    pub id: String,
    /// What the tab says: the name the person gave, else the default (`Local`, `Local 2`, …), whatever runs in it.
    pub name: String,
    /// `local`, or the launcher's id.
    pub lane: String,
    pub cwd: String,
    /// Unix milliseconds.
    #[ts(type = "number")]
    pub created_at: u64,
    /// The shell is still running.
    pub alive: bool,
    /// The chat session this terminal was carried over from.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub origin: Option<String>,
    /// The task id / issue ref the work belongs to.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub task: Option<String>,
}

/// The sessions in tab order, and which one is in front.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "terminal/types.ts")]
pub struct TerminalList {
    pub sessions: Vec<SessionInfo>,
    pub active: Option<String>,
    /// The terminal is in a window of its own, so the page does not draw it.
    pub window: bool,
}

/// What `terminal_attach` replays.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "terminal/types.ts")]
pub struct Attached {
    /// The scrollback, base64.
    pub data: String,
    /// Total bytes the session has produced up to the end of `data`.
    #[ts(type = "number")]
    pub total: u64,
}

/// One live chunk of output.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "terminal/types.ts")]
pub struct TerminalChunk {
    /// Total bytes the session has produced after this chunk (so its start is `end - len`).
    #[ts(type = "number")]
    pub end: u64,
    /// The bytes, base64.
    pub data: String,
}

#[derive(Debug, thiserror::Error)]
pub enum TerminalError {
    #[error("not a launcher: {0}")]
    Unknown(String),
    #[error("refused: {0}")]
    Refused(&'static str),
    #[error("kun has no launchers list here: {0}")]
    NoCatalog(String),
    #[error("too many terminals are open")]
    TooMany,
    #[error("could not save the conversation: {0}")]
    Save(String),
    #[error("no such terminal")]
    Gone,
    #[error("{0}")]
    Pty(String),
    /// A terminal fix the app could not rebuild from the page's request.
    #[error("{0}")]
    Fix(String),
}

impl Serialize for TerminalError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}
