use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// One open request, as the card shows it. Never carries a value: the value only travels the other way.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "secret/types.ts")]
pub struct Ask {
    pub id: String,
    pub name: String,
    pub reason: String,
    pub env: Option<String>,
    /// The agent that asks (`claude`, `opencode`, ...).
    pub from: String,
}
