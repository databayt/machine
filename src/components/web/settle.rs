use std::time::{Duration, Instant};

use super::config::STABLE_FOR;

/// How long an ask must still wait before it may start: the gap since the last ask's start, if short.
#[must_use]
pub fn gap_wait(last_start: Option<Instant>, now: Instant, min_gap: Duration) -> Duration {
    last_start.map_or(Duration::ZERO, |t| min_gap.saturating_sub(now.saturating_duration_since(t)))
}

/// Decides when an answer is final: the seat is idle, there is a new answer (or it was seen working),
/// and the text held still for [`STABLE_FOR`]. Time is whatever clock the caller feeds.
#[derive(Debug, Clone)]
pub struct Settle {
    baseline: String,
    saw_busy: bool,
    last: String,
    still_since: Option<Duration>,
}

impl Settle {
    #[must_use]
    pub fn new(baseline: &str) -> Self {
        Self { baseline: baseline.trim().to_owned(), saw_busy: false, last: String::new(), still_since: None }
    }

    /// One observation at `at` (time since the send). `Some(answer)` when it is final.
    pub fn feed(&mut self, at: Duration, busy: bool, answer: &str) -> Option<String> {
        let answer = answer.trim();
        self.saw_busy |= busy;
        let fresh = !answer.is_empty() && (self.saw_busy || answer != self.baseline);
        if busy || !fresh {
            self.last.clear();
            self.still_since = None;
            return None;
        }
        if answer != self.last {
            answer.clone_into(&mut self.last);
            self.still_since = Some(at);
            return None;
        }
        match self.still_since {
            Some(since) if at.saturating_sub(since) >= STABLE_FOR => Some(answer.to_owned()),
            _ => None,
        }
    }
}
