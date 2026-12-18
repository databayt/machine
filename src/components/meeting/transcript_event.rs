//! What a listening session said, read without naming its event type (`voice::types` is private to the voice feature):
//! the event serializes as `{"kind": "final" | "error" | "closed" | ..., ...}`.

use serde::Serialize;
use serde_json::Value;

/// The few events a transcript acts on.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Heard {
    /// A finished piece.
    Final(String),
    /// A piece that could not be decoded.
    Error(String),
    /// After `stop`: nothing more will come.
    Closed,
    /// Levels, endpoints and the rest.
    Other,
}

/// Reads one session event.
pub(super) fn heard<E: Serialize>(ev: &E) -> Heard {
    let Ok(v) = serde_json::to_value(ev) else {
        return Heard::Other;
    };
    let text = |k: &str| {
        v.get(k)
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_owned()
    };
    match v.get("kind").and_then(Value::as_str) {
        Some("final") => Heard::Final(text("text")),
        Some("error") => Heard::Error(text("msg")),
        Some("closed") => Heard::Closed,
        _ => Heard::Other,
    }
}
