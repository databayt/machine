//! The rows' shapes and the states stored for a target.

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// The event the UI listens for: sent whenever a stored state changes. No payload.
pub const EVENT: &str = "chat://ready";

/// Why a target is not ready.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "chat/types.ts")]
pub enum Reason {
    Login,
    Limit,
    Restricted,
    Missing,
    Unknown,
}

/// One row of the list: `target` is `agent:codex` or `seat:chatgpt`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "chat/types.ts")]
pub struct Ready {
    pub target: String,
    pub ready: bool,
    pub reason: Option<Reason>,
    /// When a limit ends, in the words the site or CLI used (or an ISO time).
    pub until: Option<String>,
}

impl Ready {
    pub(super) fn ok(target: &str) -> Self {
        Self { target: target.to_owned(), ready: true, reason: None, until: None }
    }

    pub(super) fn not(target: &str, reason: Reason, until: Option<String>) -> Self {
        Self { target: target.to_owned(), ready: false, reason: Some(reason), until }
    }
}

/// What is stored for a target.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Ready,
    Login,
    Limit,
    Restricted,
}

/// One target's stored state.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Stored {
    pub state: State,
    /// Seconds since the epoch when it was set.
    pub at: u64,
    /// For a limit: when it ends, as the source worded it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until: Option<String>,
    /// For a limit: when it ends, in epoch seconds, when that is known.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until_at: Option<u64>,
}
