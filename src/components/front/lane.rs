//! The intent lane in the server's answer (op `intent`): a lane id of kun's table, or `unsure`. The table is not read here:
//! the gate takes an id only when its own table has it (`gate/prepare.rs`).

use serde_json::Value;

const MAX_ID: usize = 32;

/// A short lowercase word; anything else is not a lane.
pub(super) fn intent_of(v: &Value) -> Option<String> {
    v.as_str().filter(|s| (1..=MAX_ID).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_lowercase() || b == b'_' || b == b'-')).map(str::to_owned)
}
