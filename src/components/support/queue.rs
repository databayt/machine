//! support/queue — the live queue a case sits in (`queue` in `cases.json`, written by kun's loop), as fixed words.

/// The columns of the desk's queue, in order.
pub const QUEUES: [&str; 6] = ["new", "thinking", "waiting", "sent", "followup", "done"];

/// The queue of a case: the loop's own word when it is one of [`QUEUES`]; with none (an older loop) `done` for a closed stage and
/// `new` for everything else.
#[must_use]
pub fn queue_of(raw: Option<&str>, stage: &str) -> String {
    match raw.map(str::trim) {
        Some(q) if QUEUES.contains(&q) => q.to_owned(),
        _ if stage == "done" => "done".to_owned(),
        _ => "new".to_owned(),
    }
}

/// A one-word reason (`needs-human`, `fix-pending`, ...): lowercase letters, digits and `-`, 1 to 24 characters; anything else is none.
#[must_use]
pub(super) fn word_of(raw: Option<&str>) -> Option<String> {
    let w = raw?.trim();
    ((1..=24).contains(&w.len()) && w.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')).then(|| w.to_owned())
}
