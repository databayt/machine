use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// One session another session can tag, read or message: a Machine chat or a Claude Code transcript.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "peers/types.ts", rename_all = "camelCase")]
pub struct Peer {
    /// The session id (the Claude session id for a Claude lane).
    pub id: String,
    pub title: String,
    /// The agent that runs it (`claude`, `codex`, ...), or `claude-cli` for a session started in a terminal.
    pub lane: String,
    pub repo: Option<String>,
    /// Running now: a recent transcript write (under two minutes).
    pub live: bool,
    /// Last activity, in seconds since the epoch.
    #[ts(type = "number")]
    pub updated_at: u64,
    /// The path of the full transcript, when the agent keeps one.
    pub transcript: Option<String>,
}

/// What `peers://send` carries: text another session wants queued into the chat `id`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "peers/types.ts")]
pub struct SendNotice {
    pub id: String,
    pub text: String,
}
