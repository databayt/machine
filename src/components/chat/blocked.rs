//! What a run that could not start tells the person: a reason and what would fix it, never only a line of text.
//!
//! Signed out, no plan and not installed stop here even when Fallback is Automatic: a person who thinks they are on their
//! own Claude must not be moved to a weaker model without a word. Only a usage limit moves by itself.

use crate::driver::{BlockedFix, BlockedWhy, DriverError, DriverKind, Event, Unavailable};

use super::notice::{no_route_message, private_refusal, reason_text};
use super::run::RunEnd;

/// What the card offers, the best first. Pure.
pub(super) fn fixes(why: BlockedWhy, private: bool) -> Vec<BlockedFix> {
    use BlockedFix as F;
    let mut all = match why {
        BlockedWhy::Missing => vec![F::Install, F::Free],
        BlockedWhy::Login => vec![F::Login, F::Free],
        BlockedWhy::Plan => vec![F::Billing, F::Login, F::Free],
        BlockedWhy::Private => vec![F::Claude],
        BlockedWhy::NoFree => vec![F::Pool, F::Claude],
        BlockedWhy::Seat => vec![F::Seat, F::Claude],
    };
    if private {
        all.retain(|f| *f != F::Free);
    }
    all
}

pub(super) fn event(why: BlockedWhy, private: bool, message: String) -> Event {
    Event::Blocked { why, fixes: fixes(why, private), message, seat: None }
}

/// A web chat says it is signed out with a `login:` error: that becomes the card. Every other event is unchanged.
pub(super) fn of_seat(event: Event, seat: Option<&str>) -> Event {
    match (event, seat) {
        (Event::Error { message }, Some(id)) if message.starts_with("login:") => {
            let message = message.trim_start_matches("login:").trim().to_owned();
            Event::Blocked { why: BlockedWhy::Seat, fixes: fixes(BlockedWhy::Seat, false), message, seat: Some(id.to_owned()) }
        }
        (event, _) => event,
    }
}

pub(super) fn private_event(arabic: bool) -> Event {
    event(BlockedWhy::Private, true, private_refusal(arabic))
}

/// The card for a Claude that cannot be used, or none when it only has to wait (a usage limit).
pub(super) fn why_of(why: &Unavailable) -> Option<BlockedWhy> {
    match why {
        Unavailable::NotSignedIn => Some(BlockedWhy::Login),
        Unavailable::NoSubscription => Some(BlockedWhy::Plan),
        Unavailable::UsageLimit { .. } | Unavailable::Restricted => None,
    }
}

/// The event a run closes with, when it has not closed itself.
pub(super) fn last_event(end: &RunEnd, kind: DriverKind, private: bool, seen: Option<String>, arabic: bool) -> Option<Event> {
    match end {
        RunEnd::Finished(Ok(())) | RunEnd::CutOff(..) => None,
        RunEnd::Finished(Err(e @ DriverError::NotInstalled(_))) if kind == DriverKind::Claude => Some(event(BlockedWhy::Missing, private, e.to_string())),
        RunEnd::Finished(Err(e)) => Some(Event::Error { message: e.to_string() }),
        RunEnd::Failed(message) => Some(Event::Error { message: message.clone() }),
        RunEnd::Stopped => Some(Event::Done { session: seen, ok: false, result: Some("stopped".into()) }),
        RunEnd::Unavailable(why) => Some(match why_of(why) {
            Some(card) if kind == DriverKind::Claude => event(card, private, reason_text(why, arabic)),
            _ => Event::Error { message: no_route_message(why, None, arabic) },
        }),
    }
}

#[cfg(test)]
#[path = "blocked_test.rs"]
mod tests;
