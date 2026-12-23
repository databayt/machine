//! panel — one question put to several agents at once, for the person's own chat (machine#312). Read only: every agent goes
//! through the bus as a review, so its rules hold (private work, a fixed agent, sign-in and limits, no keys, two at a time).
//! An agent that is missing, signed out or at its limit is replaced by the next one that is ready, and the answer says so.

use std::{
    collections::HashSet,
    sync::{Mutex, PoisonError},
    time::Duration,
};

use futures_util::future::join_all;

use super::{
    asker::Asker,
    bus::{self, Bus, BusRequest, Mode, PanelAnswer, Runner, Target},
    bus_parse::{agent_id, agent_name},
    queries::reply_from,
    types::Reply,
};
use crate::driver::DriverKind;

/// How many may be asked one question.
pub(super) const PANEL_MAX: usize = 4;
/// Who steps in, in this order. Hermes cannot only read, so it never does.
const STAND_INS: [DriverKind; 4] = [DriverKind::Codex, DriverKind::Opencode, DriverKind::Agy, DriverKind::Claude];
/// How often a run asks again for a free place: the whole app has two.
const PLACE_EVERY: Duration = Duration::from_millis(500);

/// One the question goes to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Who {
    Agent(DriverKind),
    Seat(String),
}

impl Who {
    /// `agent:codex` or `seat:chatgpt`, as the chat names its targets.
    pub(super) fn parse(raw: &str) -> Option<Self> {
        if let Some(id) = raw.strip_prefix("agent:") {
            return bus::AGENTS.iter().map(|(k, _)| *k).find(|k| agent_id(*k) == id).map(Self::Agent);
        }
        let seat = raw.strip_prefix("seat:")?;
        let plain = !seat.is_empty() && seat.len() <= 32 && seat.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
        plain.then(|| Self::Seat(seat.to_owned()))
    }
}

/// Whether another agent may answer instead: this one cannot, whatever the question. A rule's `refused:` is final, and so is a
/// run that began and failed.
fn cannot(kind: DriverKind, error: &str) -> bool {
    kind == DriverKind::Hermes && error.starts_with("refused: hermes") || error.starts_with("login:") || error.starts_with("limit:") || error.ends_with("is not installed on this computer")
}

fn answer(first: &str, from: &str, name: &str, reply: Reply) -> PanelAnswer {
    let text = if reply.ok { reply.text } else { reply.error }.unwrap_or_default();
    PanelAnswer { asked: first.to_owned(), from: from.to_owned(), name: name.to_owned(), ok: reply.ok && !text.trim().is_empty(), text }
}

/// Asks everyone and waits for all, in the order they were named. `token` is the chat's own run on the bus: when it ends, what is
/// still running ends too.
pub(super) async fn ask_all<A: Asker + Runner>(bus: &Bus, asker: &A, token: &str, job: &str, prompt: &str, all: &[Who]) -> Vec<PanelAnswer> {
    let claimed: Mutex<HashSet<&str>> = Mutex::new(all.iter().filter_map(|w| if let Who::Agent(k) = w { Some(agent_id(*k)) } else { None }).collect());
    let next = |now: DriverKind| {
        STAND_INS.into_iter().find(|k| *k != now && asker.available(*k) && asker.blocked(*k).is_none() && claimed.lock().unwrap_or_else(PoisonError::into_inner).insert(agent_id(*k)))
    };
    join_all(all.iter().enumerate().map(|(i, w)| {
        let next = &next;
        async move {
            match w {
                Who::Seat(seat) => {
                    let id = format!("{job}-{i}");
                    if let Err(why) = bus.check_seat(Some(token)) {
                        return answer(seat, seat, seat, Reply::failure(&id, why));
                    }
                    let events = asker.ask(seat, &crate::gate::redact::redact(prompt).0).await;
                    answer(seat, seat, seat, reply_from(&id, &events))
                }
                Who::Agent(first) => {
                    let (mut kind, mut turn) = (*first, 0);
                    loop {
                        turn += 1;
                        let id = format!("{job}-{i}-{turn}");
                        let req = BusRequest { id, target: Target::Agent(kind), prompt: prompt.to_owned(), mode: Mode::Review, from: Some(token.to_owned()), title: String::new(), ratio: None };
                        let reply = loop {
                            let r = bus.handle(asker, &req).await;
                            if r.error.as_deref().is_some_and(|e| e.starts_with("busy:")) {
                                tokio::time::sleep(PLACE_EVERY).await;
                                continue;
                            }
                            break r;
                        };
                        if let Some(e) = reply.error.as_deref().filter(|e| cannot(kind, e))
                            && let Some(other) = next(kind)
                        {
                            tracing::info!("panel: {} cannot answer ({e}); {} does", agent_id(kind), agent_id(other));
                            kind = other;
                            continue;
                        }
                        return answer(agent_name(*first), agent_id(kind), agent_name(kind), reply);
                    }
                }
            }
        }
    }))
    .await
}

#[cfg(test)]
#[path = "panel_test.rs"]
mod tests;
