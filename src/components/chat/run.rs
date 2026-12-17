//! One driver run: its events, the held opening and how it ended.

use tauri::ipc::Channel;
use tokio::sync::oneshot;

use crate::{
    model::{
        Brain,
        ladder::{self, RungGate},
    },
    driver::{self, DriverError, DriverKind, Event, Job, Unavailable},
    pack::station::{self, RunClock},
    sessions,
};

/// What the session record and the sink need to know about a run.
pub(super) struct RunCtx {
    pub(super) title: String,
    pub(super) department: String,
    pub(super) repo: Option<String>,
    /// The task the ask ran for (`inputs.task_id`), so the saved chat remembers it.
    pub(super) task: Option<String>,
    /// The sub-department the ask was filed under.
    pub(super) sub: Option<String>,
    /// The repo block the ask is about.
    pub(super) block: Option<String>,
    /// What the chat bus needs to register this run's agent process (see `door::bus`).
    pub(super) bus: crate::door::bus::CallerCtx,
}

/// How one driver run ended.
pub(super) enum RunEnd {
    /// The driver returned (its own `Done` / `Error` events already went out).
    Finished(Result<(), DriverError>),
    /// The person stopped it.
    Stopped,
    /// Claude was unavailable; nothing of the run reached the UI.
    Unavailable(Unavailable),
    /// The fallback could not run: one line for the UI.
    Failed(String),
}

/// Holds a Claude run's opening events until it is clear the run is not just "Claude unavailable":
/// the CLI prints its sign-in / limit line as an assistant message and a failed result, which must
/// not reach the chat as an answer when a fallback is about to take over. Pure.
#[derive(Debug, Default)]
pub(super) struct Gate {
    held: Vec<Event>,
    committed: bool,
    hit: Option<Unavailable>,
    /// The streamed text held so far.
    draft: String,
}

impl Gate {
    /// Takes one event; returns what may be shown now.
    pub(super) fn push(&mut self, event: Event) -> Vec<Event> {
        if self.committed {
            return vec![event];
        }
        match &event {
            Event::Started { .. } | Event::Init { .. } | Event::Usage { .. } => self.held.push(event),
            // Pieces wait until there is enough of them to tell an answer from a failure line.
            Event::Delta { text } if driver::may_be_unavailable(&mut self.draft, text) => self.held.push(event),
            Event::Text { text } if driver::classify_unavailable(text).is_some() => self.held.push(event),
            Event::Done { ok: false, result: Some(r), .. } if driver::classify_unavailable(r).is_some() => {
                self.hit = driver::classify_unavailable(r);
                self.held.push(event);
            }
            Event::Error { message } if driver::classify_unavailable(message).is_some() => {
                self.hit = driver::classify_unavailable(message);
                self.held.push(event);
            }
            _ => {
                self.committed = true;
                let mut out = std::mem::take(&mut self.held);
                out.push(event);
                return out;
            }
        }
        Vec::new()
    }

    /// The run is over. `Err(why)` when it failed as unavailable (the held events are dropped);
    /// `Ok(events)` is whatever was still held back.
    pub(super) fn finish(&mut self) -> Result<Vec<Event>, Unavailable> {
        match self.hit.take() {
            Some(why) if !self.committed => Err(why),
            _ => Ok(std::mem::take(&mut self.held)),
        }
    }
}

/// Records the session under the agent that really ran it (`kind`: a fallback is not the chosen one) and
/// sends the event to the UI.
fn deliver(event: Event, kind: DriverKind, ctx: &RunCtx, seen: &mut Option<String>, channel: &Channel<Event>) {
    let id = match &event {
        Event::Started { session } => Some(session.clone()),
        Event::Done { session: Some(s), .. } => Some(s.clone()),
        _ => None,
    };
    if let Some(id) = id {
        if let Err(e) = sessions::touch(&id, &ctx.title, &ctx.department, ctx.repo.as_deref(), kind, ctx.task.as_deref(), ctx.sub.as_deref(), ctx.block.as_deref()) {
            tracing::warn!("could not record session: {e}");
        } else if ctx.bus.private && let Err(e) = sessions::mark_private(&id) {
            tracing::warn!("could not mark session private: {e}");
        }
        crate::permit::belongs(&ctx.bus.root_job, &id);
        *seen = Some(id);
    }
    if channel.send(event).is_err() {
        tracing::debug!("chat channel closed");
    }
}

/// Runs `job` once, streaming to the UI. With `gated` the opening events are held (see [`Gate`]) and a
/// run that fails as "Claude unavailable" ends as [`RunEnd::Unavailable`] with nothing shown.
pub(super) async fn run_job(
    job: &Job,
    rx: &mut oneshot::Receiver<()>,
    gated: bool,
    ctx: &RunCtx,
    channel: &Channel<Event>,
    seen: &mut Option<String>,
    clock: &mut RunClock,
) -> RunEnd {
    let mut gate = Gate { committed: !gated, ..Gate::default() };
    clock.spawn.get_or_insert_with(station::now_ms);
    // The run's process gets its bus token, kept until the process is gone.
    let (job, bus_guard) = crate::door::bus::global().attach(job, &ctx.bus);
    let job = &job;
    let outcome = {
        let emit = |event: Event| {
            clock.first_event.get_or_insert_with(station::now_ms);
            for e in gate.push(event) {
                deliver(e, job.driver, ctx, seen, channel);
            }
        };
        tokio::select! {
            r = driver::run(job, emit) => Some(r),
            _ = &mut *rx => None,
        }
    };
    drop(bus_guard);
    match gate.finish() {
        Err(why) if outcome.is_some() => return RunEnd::Unavailable(why),
        Err(_) => {}
        Ok(held) => {
            for e in held {
                deliver(e, job.driver, ctx, seen, channel);
            }
        }
    }
    outcome.map_or(RunEnd::Stopped, RunEnd::Finished)
}

/// Routes that are installed with a key, in fallback order (see `model::ladder`).
pub(super) async fn ready_routes() -> Vec<Brain> {
    ladder::ready_routes().await
}

/// Whether a failed run should be re-run on a free route: only a Claude-driver run on the Claude
/// route, on its first attempt, that failed as "Claude unavailable", and never private work.
pub(super) fn should_fall_back(kind: DriverKind, configured: Brain, attempt: u8, why: Option<&Unavailable>, private: bool) -> bool {
    !private && kind == DriverKind::Claude && !configured.is_free() && attempt == 0 && why.is_some()
}

/// Runs a ladder rung's job once behind a [`RungGate`]. A rung that ended without delivering an
/// answer is [`RunEnd::Failed`] (the ladder goes on); anything delivered, or a stop, ends the ladder.
/// With `own_session` false (another agent or a chat seat answering for Claude) the run's session id never
/// reaches the chat: the next turn starts a fresh Claude session instead of resuming an id Claude has never
/// seen, and Sessions never lists a foreign session as a Claude one.
pub(super) async fn run_rung(job: &Job, own_session: bool, rx: &mut oneshot::Receiver<()>, ctx: &RunCtx, channel: &Channel<Event>, seen: &mut Option<String>, clock: &mut RunClock) -> RunEnd {
    let mut gate = RungGate::default();
    clock.spawn.get_or_insert_with(station::now_ms);
    let (job, bus_guard) = crate::door::bus::global().attach(job, &ctx.bus);
    let job = &job;
    let outcome = {
        let emit = |event: Event| {
            clock.first_event.get_or_insert_with(station::now_ms);
            let Some(event) = (if own_session { Some(event) } else { sessionless(event) }) else { return };
            for e in gate.push(event) {
                deliver(e, job.driver, ctx, seen, channel);
            }
        };
        tokio::select! {
            r = driver::run(job, emit) => Some(r),
            _ = &mut *rx => None,
        }
    };
    drop(bus_guard);
    let delivered = gate.committed;
    match (gate.finish(), outcome) {
        (_, None) => RunEnd::Stopped,
        (Err(message), Some(_)) => RunEnd::Failed(if message.trim().is_empty() { "it ended without an answer".to_owned() } else { message }),
        (Ok(_), Some(Err(e))) if !delivered => RunEnd::Failed(e.to_string()),
        (Ok(held), Some(result)) => {
            for e in held {
                deliver(e, job.driver, ctx, seen, channel);
            }
            RunEnd::Finished(result)
        }
    }
}

/// An event from a run that answers for Claude: no `Started`, and a `Done` without its session.
pub(super) fn sessionless(event: Event) -> Option<Event> {
    match event {
        Event::Started { .. } => None,
        Event::Done { ok, result, .. } => Some(Event::Done { session: None, ok, result }),
        other => Some(other),
    }
}
