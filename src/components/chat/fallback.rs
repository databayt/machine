//! The fallback ladder: what is tried when the chosen agent is unavailable.

use tauri::ipc::Channel;
use tokio::sync::oneshot;

use crate::{
    model::{
        self, Brain,
        ladder::{self, Rung},
    },
    driver::{self, DriverKind, Event, Job, Unavailable},
    pack::station::RunClock,
    brainstorm,
};

use super::notice::{fallback_notice, no_route_message, reason_text};
use super::run::{RunCtx, RunEnd, ready_routes, run_rung};
use super::setup::{RunSetup, SetupInputs};
use super::types::ChatError;

/// Seats tried first, in order; any other seat with an adapter follows in catalog order.
const SEAT_ORDER: [&str; 4] = ["gemini", "chatgpt", "deepseek", "glm"];

/// What to try, in order, when `failed` (the driver the person chose) is unavailable: the person's own Claude when it was
/// another agent that failed (a free route is for when Claude itself cannot answer), then ready free routes, then
/// the other installed agents (the shared order in `model::ladder`), then web seats that have an adapter.
/// Empty for private work, which never leaves Claude. At most one rung per route, agent and seat. Pure.
pub(super) fn ladder_after(failed: DriverKind, private: bool, routes: &[Brain], installed: &[DriverKind], seats: &[brainstorm::SeatInfo]) -> Vec<Rung> {
    if private {
        return Vec::new();
    }
    let mut out: Vec<Rung> = Vec::new();
    let claude = Rung::Agent(DriverKind::Claude);
    if failed != DriverKind::Claude && installed.contains(&DriverKind::Claude) {
        out.push(claude.clone());
    }
    for route in routes {
        let rung = Rung::Route(*route);
        if route.is_free() && !out.contains(&rung) {
            out.push(rung);
        }
    }
    out.extend(ladder::agent_rungs(installed, failed).into_iter().filter(|r| *r != claude));
    let usable = |s: &&brainstorm::SeatInfo| s.adapter && brainstorm::valid_seat_id(&s.id);
    let preferred = SEAT_ORDER.iter().filter_map(|id| seats.iter().filter(usable).find(|s| s.id == *id));
    let others = seats.iter().filter(usable).filter(|s| !SEAT_ORDER.contains(&s.id.as_str()));
    for seat in preferred.chain(others) {
        let rung = Rung::Seat(seat.id.clone());
        if !out.contains(&rung) {
            out.push(rung);
        }
    }
    out
}

/// [`ladder_after`] for Claude failing, the usual case.
#[cfg(test)]
pub(super) fn ladder(private: bool, routes: &[Brain], installed: &[DriverKind], seats: &[brainstorm::SeatInfo]) -> Vec<Rung> {
    ladder_after(DriverKind::Claude, private, routes, installed, seats)
}

/// What a rung is called in notices and in the closing message.
fn rung_label(rung: &Rung, seats: &[brainstorm::SeatInfo]) -> String {
    match rung {
        Rung::Seat(id) => seats.iter().find(|s| s.id == *id).map_or_else(|| id.clone(), |s| s.name.clone()),
        other => ladder::rung_name(other),
    }
}

/// The line shown (as agent text) before a ladder hop that is not a free route.
pub(super) fn hop_notice(why: &Unavailable, rung: &Rung, label: &str, arabic: bool) -> String {
    let reason = reason_text(why, arabic);
    match (rung, arabic) {
        (Rung::Route(b), _) => fallback_notice(why, *b, arabic),
        (Rung::Agent(_) | Rung::OpencodeFree(_), false) => format!("Note: Claude isn't available ({reason}). Trying {label}."),
        (Rung::Agent(_) | Rung::OpencodeFree(_), true) => format!("ملاحظة: Claude غير متاح ({reason}). تجربة {label}."),
        (Rung::Seat(_), false) => format!("Note: Claude isn't available ({reason}). Trying {label}, a chat site you're signed in to; it can read what it sends."),
        (Rung::Seat(_), true) => format!("ملاحظة: Claude غير متاح ({reason}). تجربة {label}، موقع محادثة سجّلتَ الدخول إليه، ويستطيع قراءة ما يُرسل إليه."),
    }
}

/// Why the ladder is being climbed: Claude was unavailable (its own words), or another driver failed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Cause {
    Unavailable(Unavailable),
    /// A driver other than Claude ended before it answered.
    Failed { driver: DriverKind, message: String },
}

/// A failure message as a fallback reason: redacted, one line, at most 200 characters.
pub(super) fn fallback_reason(message: &str) -> String {
    let (clean, _) = crate::gate::redact::redact(message);
    clean.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(200).collect()
}

impl Cause {
    /// Why the ladder is climbed, in a few words (the first `fallback` event's reason).
    pub(super) fn reason(&self) -> String {
        match self {
            Self::Unavailable(why) => reason_text(why, false),
            Self::Failed { message, .. } => fallback_reason(message),
        }
    }

    /// The driver that failed, which the ladder leaves out.
    pub(super) fn driver(&self) -> DriverKind {
        match self {
            Self::Unavailable(_) => DriverKind::Claude,
            Self::Failed { driver, .. } => *driver,
        }
    }

    /// The line before a hop.
    pub(super) fn hop_notice(&self, rung: &Rung, label: &str, arabic: bool) -> String {
        match self {
            Self::Unavailable(why) => hop_notice(why, rung, label, arabic),
            Self::Failed { driver, message } => {
                let name = ladder::rung_name(&Rung::Agent(*driver));
                let message = message.trim();
                match (rung, arabic) {
                    (Rung::Seat(_), false) => format!("Note: {name} didn't answer ({message}). Trying {label}, a chat site you're signed in to; it can read what it sends."),
                    (Rung::Seat(_), true) => format!("ملاحظة: {name} لم يُجب ({message}). تجربة {label}، موقع محادثة سجّلتَ الدخول إليه، ويستطيع قراءة ما يُرسل إليه."),
                    (_, false) => format!("Note: {name} didn't answer ({message}). Trying {label}."),
                    (_, true) => format!("ملاحظة: {name} لم يُجب ({message}). تجربة {label}."),
                }
            }
        }
    }

    /// The closing error when every rung failed.
    pub(super) fn failure(&self, tried: &[(String, String)], arabic: bool) -> String {
        match self {
            Self::Unavailable(why) => ladder_failure(why, tried, arabic),
            Self::Failed { driver, message } => {
                let name = ladder::rung_name(&Rung::Agent(*driver));
                let list = tried.iter().map(|(n, e)| format!("{n} ({})", e.trim())).collect::<Vec<_>>().join(if arabic { "، " } else { "; " });
                match (tried.is_empty(), arabic) {
                    (true, false) => format!("{name} didn't answer ({}).", message.trim()),
                    (true, true) => format!("{name} لم يُجب ({}).", message.trim()),
                    (false, false) => format!("{name} didn't answer ({}). Tried: {list}. None of them answered. Check Settings → Model.", message.trim()),
                    (false, true) => format!("{name} لم يُجب ({}). جرّبتُ: {list}. لم يُجب أيٌّ منها. راجع الإعدادات ← النموذج.", message.trim()),
                }
            }
        }
    }
}

/// The closing error when every rung failed: what was tried, and why each stopped.
pub(super) fn ladder_failure(why: &Unavailable, tried: &[(String, String)], arabic: bool) -> String {
    if tried.is_empty() {
        return no_route_message(why, None, arabic);
    }
    let reason = reason_text(why, arabic);
    let list = tried.iter().map(|(name, e)| format!("{name} ({})", e.trim())).collect::<Vec<_>>().join(if arabic { "، " } else { "; " });
    if arabic {
        format!("Claude غير متاح ({reason}). جرّبتُ: {list}. لم يُجب أيٌّ منها. راجع الإعدادات ← النموذج.")
    } else {
        format!("Claude isn't available ({reason}). Tried: {list}. None of them answered. Check Settings → Model.")
    }
}

/// The routes that are ready, the agents installed here, and the seats kun lists (blocking work off the async thread).
async fn ladder_inputs() -> (Vec<Brain>, Vec<DriverKind>, Vec<brainstorm::SeatInfo>) {
    let routes = ready_routes().await;
    let (installed, seats) = tokio::task::spawn_blocking(|| {
        let installed = driver::detect().into_iter().filter(|d| d.installed).map(|d| d.kind).collect::<Vec<_>>();
        (installed, brainstorm::seat_infos())
    })
    .await
    .unwrap_or_default();
    (routes, installed, seats)
}

/// Walks the ladder once, telling the UI before each hop: free routes, other installed agents, then
/// signed-in chat sites. Each rung gets one attempt; a rung that ends without delivering an answer
/// (setup error, failed run) leads to the next. Never an API key, never a loop.
#[allow(clippy::too_many_arguments)] // the pieces of one run
pub(super) async fn climb(
    inputs: &SetupInputs,
    make_job: &impl Fn(RunSetup) -> Result<Job, ChatError>,
    make_alt_job: &impl Fn(RunSetup, DriverKind, Option<&str>) -> Result<Job, ChatError>,
    cause: &Cause,
    arabic: bool,
    rx: &mut oneshot::Receiver<()>,
    ctx: &RunCtx,
    channel: &Channel<Event>,
    seen: &mut Option<String>,
    clock: &mut RunClock,
) -> RunEnd {
    let (routes, installed, seats) = ladder_inputs().await;
    let rungs = ladder_after(cause.driver(), false, &routes, &installed, &seats);
    let mut tried: Vec<(String, String)> = Vec::new();
    // Where the ladder stands, and why it left it: the first rung leaves the driver that failed.
    let mut from = ladder::rung_name(&Rung::Agent(cause.driver()));
    let mut left_because = cause.reason();
    for rung in rungs {
        let label = rung_label(&rung, &seats);
        let prepared = match &rung {
            Rung::Route(b) => inputs.setup(*b).await.and_then(make_job),
            Rung::Agent(k) => inputs.setup_as(*k, Brain::Claude).await.and_then(|s| make_alt_job(s, *k, None)),
            Rung::OpencodeFree(model) => inputs.setup_as(DriverKind::Opencode, Brain::Claude).await.and_then(|s| make_alt_job(s, DriverKind::Opencode, None)).map(|mut j| {
                j.extra_args = vec!["--model".to_owned(), model.clone()];
                j
            }),
            Rung::Seat(id) => inputs.setup_as(DriverKind::Web, Brain::Claude).await.and_then(|s| make_alt_job(s, DriverKind::Web, Some(id))),
        };
        let job = match prepared {
            Ok(j) => j,
            Err(e) => {
                tried.push((label, e.to_string()));
                continue;
            }
        };
        let _ = channel.send(Event::Text { text: cause.hop_notice(&rung, &label, arabic) });
        let _ = channel.send(Event::Fallback { from: from.clone(), to: label.clone(), reason: left_because.clone() });
        let end = run_rung(&job, matches!(rung, Rung::Route(_)), rx, ctx, channel, seen, clock).await;
        match end {
            RunEnd::Failed(message) => {
                from.clone_from(&label);
                left_because = fallback_reason(&message);
                tried.push((label, message));
            }
            other => {
                // Only a free route sticks for the rest of the session.
                if let (Rung::Route(route), Some(id)) = (&rung, seen.as_deref()) {
                    model::fallback_set(id, *route);
                }
                return other;
            }
        }
    }
    RunEnd::Failed(cause.failure(&tried, arabic))
}
