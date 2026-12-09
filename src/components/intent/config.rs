use std::time::Duration;

/// How long the folded index is kept before it is built again.
pub(super) const STALE: Duration = Duration::from_mins(2);

/// The longest text, in bytes, one call reads.
pub(super) const TEXT_MAX: usize = 100_000;

pub(super) const LIST_MAX: usize = 2000;

pub(super) const WORD_MAX: usize = 500;

/// How long `questions` waits for a list that is still being read: about a second in all.
pub(super) const COLD_TRIES: u32 = 8;

pub(super) const COLD_WAIT: Duration = Duration::from_millis(125);
