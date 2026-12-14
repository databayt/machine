//! The `timing` event of kun's talk route: where the server spent the time before the first word (CONVERSE.md, "Brain").
//! Measurement only: a field that is missing or of the wrong type is left absent, and an event with nothing usable in it
//! is ignored. It never fails a turn.

use serde_json::Value;

use super::super::turnlog::KunTiming;

/// The brief sources the server names; any other word is dropped.
const BRIEF: [&str; 7] = ["memory", "shared", "stale", "built", "fallback", "late", "none"];
/// The knowledge-search states the server names.
const NOTES: [&str; 4] = ["hit", "none", "late", "off"];

/// A whole non-negative number, as a `u32` (a larger one saturates, the turn log caps it again).
fn number(v: &Value) -> Option<u32> {
    v.as_u64().map(|n| u32::try_from(n).unwrap_or(u32::MAX))
}

/// One of the documented `words`, else nothing.
fn word(v: &Value, words: &[&str]) -> Option<String> {
    v.as_str().filter(|w| words.contains(w)).map(str::to_owned)
}

/// The event's JSON as a timing, or `None` when it holds nothing usable.
#[must_use]
pub(super) fn parse(v: &Value) -> Option<KunTiming> {
    let t = KunTiming {
        auth: number(&v["ms"]["auth"]),
        brief: number(&v["ms"]["brief"]),
        notes: number(&v["ms"]["notes"]),
        ledger: number(&v["ms"]["ledger"]),
        model: number(&v["ms"]["model"]),
        total: number(&v["ms"]["total"]),
        from: word(&v["brief"], &BRIEF),
        found: word(&v["notes"], &NOTES),
        tin: number(&v["tokens"]["in"]),
        read: number(&v["tokens"]["read"]),
        write: number(&v["tokens"]["write"]),
        n: number(&v["inst"]["n"]),
        // The server says milliseconds; the row keeps seconds, which is all an instance's age is read for.
        age: number(&v["inst"]["age"]).map(|ms| ms / 1000),
    };
    (!t.is_empty()).then_some(t)
}

#[cfg(test)]
#[path = "talk_timing_test.rs"]
mod tests;
