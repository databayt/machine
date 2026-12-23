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
    /// The worker is Claude Code as it is; the session keeps it.
    pub(super) plain: bool,
    /// The run is private or its chat cites client data: the session keeps the mark, also while the data policy is open.
    pub(super) cites: bool,
    /// The page says a client's record is in the chat itself.
    pub(super) cited: bool,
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
    /// Claude's limit stopped the run after its answer began; the closing events that say so are held.
    CutOff(Unavailable, Vec<Event>),
}

/// Holds a Claude run's opening events until it is clear the run is not just "Claude unavailable":
/// the CLI prints its sign-in / limit line as an assistant message and a failed result, which must
/// not reach the chat as an answer when a fallback is about to take over. Pure.
#[derive(Debug, Default)]
pub(super) struct Gate {
    held: Vec<Event>,
    committed: bool,
    hit: Option<Unavailable>,
    /// The streamed text of the message being written.
    draft: String,
    /// The message being written has shown it is an answer: its pieces go out at once.
    clear: bool,
}

impl Gate {
    /// Takes one event; returns what may be shown now. After the answer began, a usage-limit line at the end of the run is
    /// still held: the run may go on elsewhere ([`Gate::cut_off`]).
    pub(super) fn push(&mut self, event: Event) -> Vec<Event> {
        let hold = match &event {
            Event::Started { .. } | Event::Init { .. } | Event::Usage { .. } => !self.committed,
            // Pieces wait until there is enough of them to tell an answer from a failure line.
            Event::Delta { text } => !self.clear && driver::may_be_unavailable(&mut self.draft, text),
            Event::Text { text } => driver::classify_unavailable(text).is_some(),
            Event::Done { ok: false, result: Some(r), .. } => self.note(r),
            Event::Error { message } => self.note(message),
            _ => false,
        };
        match &event {
            Event::Delta { .. } if !hold => self.clear = true,
            Event::Text { .. } | Event::Tool { .. } => {
                self.draft.clear();
                self.clear = false;
            }
            _ => {}
        }
        if hold {
            self.held.push(event);
            return Vec::new();
        }
        self.committed = true;
        self.hit = None;
        let mut out = std::mem::take(&mut self.held);
        out.push(event);
        out
    }

    fn note(&mut self, text: &str) -> bool {
        let why = driver::classify_unavailable(text);
        let hit = why.is_some();
        if hit {
            self.hit = why;
        }
        hit
    }

    /// The run hit a usage limit after its answer began: why, with the closing events still held.
    pub(super) fn cut_off(&mut self) -> Option<Unavailable> {
        if self.committed { self.hit.take() } else { None }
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

/// Sends events a gate held, as they came.
pub(super) fn deliver_all(events: Vec<Event>, kind: DriverKind, ctx: &RunCtx, seen: &mut Option<String>, channel: &Channel<Event>) {
    for e in events {
        deliver(e, kind, ctx, seen, channel);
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
        } else if ctx.cites && let Err(e) = sessions::mark_private(&id) {
            tracing::warn!("could not mark session private: {e}");
        }
        if ctx.cited && let Err(e) = sessions::mark_cited(&id) {
            tracing::warn!("could not mark the session's client record: {e}");
        }
        if ctx.plain && let Err(e) = sessions::mark_plain(&id) {
            tracing::warn!("could not mark session plain: {e}");
        }
        crate::permit::belongs(&ctx.bus.root_job, &id);
        *seen = Some(id);
    }
    crate::ending::note(&ctx.bus.root_job, ctx.bus.private, ctx.repo.as_deref(), &event);
    if channel.send(event).is_err() {
        tracing::debug!("chat channel closed");
    }
}

/// Marks the first sign of life and the first words of the answer, once per ask: a fallback's words count as the answer.
fn stamp(clock: &mut RunClock, event: &Event) {
    let now = station::now_ms();
    clock.first_event.get_or_insert(now);
    if matches!(event, Event::Delta { text } | Event::Text { text } if !text.trim().is_empty()) {
        clock.first_word.get_or_insert(now);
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
            stamp(clock, &event);
            for e in gate.push(super::blocked::of_seat(event, job.seat.as_deref())) {
                deliver(e, job.driver, ctx, seen, channel);
            }
        };
        tokio::select! {
            r = driver::run(job, emit) => Some(r),
            _ = &mut *rx => None,
        }
    };
    drop(bus_guard);
    let cut = gate.cut_off().filter(|_| outcome.is_some());
    match gate.finish() {
        Ok(held) if let Some(why) = cut => return RunEnd::CutOff(why, held),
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
            stamp(clock, &event);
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
