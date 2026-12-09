//! What a run's end means for its target.

use crate::driver::{self, Event, Unavailable};

use super::store::set;
use super::types::State;

/// The state a run's failure text means, with the limit's end when it names one.
#[must_use]
pub fn classify_text(text: &str) -> Option<(State, Option<String>)> {
    let t = text.trim();
    // A seat's own words (the adapter's `limit:` / `login:` lines).
    if let Some(rest) = t.strip_prefix("limit:") {
        return Some((State::Limit, Some(rest.trim().to_owned()).filter(|r| !r.is_empty())));
    }
    if t.starts_with("login:") {
        return Some((State::Login, None));
    }
    if t.contains("has restricted Gemini") {
        return Some((State::Restricted, None));
    }
    match driver::classify_unavailable(t)? {
        Unavailable::NotSignedIn | Unavailable::NoSubscription => Some((State::Login, None)),
        Unavailable::UsageLimit { resets_at } => Some((State::Limit, resets_at)),
        Unavailable::Restricted => Some((State::Restricted, None)),
    }
}

/// Watches a run's events and says what its end means for the target.
#[derive(Debug, Default)]
pub struct Watch {
    last: Option<Last>,
}

#[derive(Debug)]
enum Last {
    Done { ok: bool, result: Option<String> },
    Error(String),
}

impl Watch {
    /// Takes one event of the run.
    pub fn see(&mut self, event: &Event) {
        match event {
            // A bare failed `done` after an error adds nothing: the error's words stay.
            Event::Done { ok: false, result: None, .. } if matches!(self.last, Some(Last::Error(_))) => {}
            Event::Done { ok, result, .. } => self.last = Some(Last::Done { ok: *ok, result: result.clone() }),
            Event::Error { message } => self.last = Some(Last::Error(message.clone())),
            _ => {}
        }
    }

    /// The state the run ended in: an answer is ready; a sign-in, limit or account error is that state; any other
    /// ending says nothing.
    #[must_use]
    pub fn verdict(&self) -> Option<(State, Option<String>)> {
        match self.last.as_ref()? {
            Last::Done { ok: true, .. } => Some((State::Ready, None)),
            Last::Done { ok: false, result: Some(r) } => classify_text(r),
            Last::Done { .. } => None,
            Last::Error(m) => classify_text(m),
        }
    }

    /// Records the verdict for `target` in the app's folder.
    pub fn finish(&self, target: &str) {
        if let Some((state, until)) = self.verdict() {
            set(target, state, until.as_deref());
        }
    }
}
