//! What the request before this one was, so "now make it bold" means something. It stays on this computer and goes only
//! to the person's own planner.

use std::{
    sync::{Mutex, PoisonError},
    time::{Duration, Instant},
};

use super::types::Phase;

/// Older than this, a request is not what "it" means any more.
const FRESH: Duration = Duration::from_mins(5);
/// The most letters kept of each half.
const MAX: usize = 400;

struct Last {
    at: Instant,
    task: String,
    end: String,
}

#[derive(Default)]
pub(super) struct Earlier(Mutex<Option<Last>>);

fn cut(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(MAX).collect()
}

impl Earlier {
    pub(super) fn ended(&self, task: &str, phase: Phase, text: &str) {
        let end = match phase {
            Phase::Done => format!("done. {}", cut(text)),
            Phase::Failed => format!("it did not work. {}", cut(text)),
            Phase::Declined => "the user said no".to_owned(),
            _ => "the user stopped it".to_owned(),
        };
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(Last { at: Instant::now(), task: cut(task), end: end.trim().to_owned() });
    }

    /// The task as the planner reads it: with the request before it when that is fresh.
    pub(super) fn with(&self, task: &str) -> String {
        match self.0.lock().unwrap_or_else(PoisonError::into_inner).as_ref().filter(|l| l.at.elapsed() < FRESH) {
            Some(l) => format!("{task}\n\n(Only for what \"it\" or \"that\" means, not something to do again: just before this the user asked {:?}, and it ended: {:?})", l.task, l.end),
            None => task.to_owned(),
        }
    }
}

#[cfg(test)]
#[path = "earlier_test.rs"]
mod tests;
