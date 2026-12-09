//! What the page reads: the status and the activity log. Exported to `types.ts` by `cargo test`.

use serde::Serialize;
use ts_rs::TS;

use super::{backend::Permissions, protocol::ErrorCode};

/// One mutating call, as the activity log and the `computer://activity` event carry it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "computer/types.ts")]
pub struct Activity {
    /// Epoch milliseconds.
    #[ts(type = "number")]
    pub at: u64,
    /// The agent: `claude`, `opencode`, ...
    pub provider: String,
    pub tool: String,
    /// The agent's own one-line reason (`action_summary`).
    pub summary: String,
    pub ok: bool,
    pub error: Option<ErrorCode>,
}

/// One run that has asked for access.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "computer/types.ts")]
#[allow(clippy::struct_excessive_bools, reason = "four independent grants")]
pub struct SessionView {
    pub provider: String,
    pub apps: Vec<String>,
    pub full_control: bool,
    pub clipboard_read: bool,
    pub clipboard_write: bool,
    pub system_combos: bool,
}

/// `computer_status`: what the OS lets Kun do, and who is using it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "computer/types.ts")]
pub struct ComputerStatus {
    pub permissions: Permissions,
    pub sessions: Vec<SessionView>,
}
