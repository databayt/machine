use std::io;

use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::driver::DriverKind;

/// One remembered conversation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "sessions/types.ts")]
pub struct Session {
    pub id: String,
    pub title: String,
    pub department: String,
    /// The repository the run was limited to; absent for "all repos" and for older sessions.
    #[serde(default)]
    pub repo: Option<String>,
    pub driver: DriverKind,
    /// The task id / issue ref the chat ran for; absent for chats outside a task and for older sessions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub task: Option<String>,
    /// The sub-department the chat ran under (a lowercase keyword); absent for older sessions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub sub: Option<String>,
    /// The repository block the chat is about (a lowercase keyword); absent for older sessions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub block: Option<String>,
    /// The chat's work is private (its department's, its formula's, or a client's record it cites): every later run of it is. Absent for older sessions.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[ts(skip)]
    pub private: bool,
    /// A client's record is in the chat itself: opened again, it still files no public issue. Absent for older sessions.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[ts(optional, as = "Option<bool>")]
    pub cited: bool,
    /// The chat's worker is Claude Code as it is, not a department's lead: every later turn keeps it. Absent for older sessions.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[ts(skip)]
    pub plain: bool,
    #[ts(type = "number")]
    pub created_at: u64,
    #[ts(type = "number")]
    pub updated_at: u64,
}

#[derive(Debug, thiserror::Error)]
pub enum SessionsError {
    #[error("session id is invalid")]
    BadId,
    #[error("title must be 1 to 120 characters")]
    BadTitle,
    #[error("no such session")]
    NotFound,
    #[error("could not find the home folder")]
    NoHome,
    #[error("sessions.json is damaged ({0}); fix or delete it")]
    Corrupt(String),
    #[error("{0}")]
    Io(#[from] io::Error),
}

impl Serialize for SessionsError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Default, Serialize, Deserialize)]
pub(super) struct File {
    #[serde(default)]
    pub(super) sessions: Vec<Session>,
}

/// One conversation of the Claude CLI itself, as its transcript folder lists it: the sessions a
/// person started in a terminal inside the repo, which the app can pick up again.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "sessions/types.ts", rename_all = "camelCase")]
pub struct CliSession {
    pub id: String,
    /// The first thing the person typed, one line, at most 80 characters (empty when it is not in the head of the file).
    pub title: String,
    /// The transcript's last write, in seconds since the epoch.
    #[ts(type = "number")]
    pub updated_at: u64,
}
