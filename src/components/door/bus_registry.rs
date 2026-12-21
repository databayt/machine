use std::{
    collections::HashMap,
    sync::{Arc, LazyLock, Mutex, PoisonError},
};

use tauri::{Emitter as _, Runtime};
use tokio::sync::{oneshot, watch};

use super::{
    bus_parse::cap,
    bus_rules::{CallerCtx, RunRecord},
    bus_types::BusResult,
    config::{BUS_ENV, EVENT, EVENT_TEXT_MAX, MAX_AGENT_RUNS},
};
use crate::driver::{DriverKind, Job};

type Sink = Arc<dyn Fn(BusResult) + Send + Sync>;

pub(super) struct Entry {
    pub(super) rec: RunRecord,
    /// Dropped with the record: every run that subscribed sees it close and stops.
    pub(super) gone: watch::Sender<()>,
}

#[derive(Default)]
pub(super) struct Limits {
    pub(super) agents: usize,
    pub(super) images: usize,
}

#[derive(Default)]
pub(super) struct Inner {
    pub(super) runs: Mutex<HashMap<String, Entry>>,
    pub(super) limits: Mutex<Limits>,
    pub(super) sink: Mutex<Option<Sink>>,
    pub(super) pictures: Mutex<HashMap<String, oneshot::Sender<()>>>,
}

pub(super) fn locked<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The registry, the two limits and the way to the chat. One for the app; a test makes its own.
#[derive(Clone, Default)]
pub struct Bus(pub(super) Arc<Inner>);

static GLOBAL: LazyLock<Bus> = LazyLock::new(Bus::default);

/// The app's bus.
#[must_use]
pub fn global() -> &'static Bus {
    &GLOBAL
}

/// The part of a run's record another feature may read: that the run is alive, which agent it is and what it is
/// called. Never the record itself (its cwd, mode and settings stay inside the door).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunInfo {
    /// The run's own job id.
    pub job_id: String,
    /// The agent's short name (`claude`, `opencode`, ...): who will see the screen.
    pub provider_label: String,
}

/// A registered run. Dropping it (the process ended, stopped or failed) removes the token and cancels the
/// runs it asked for. Not `Debug`: the token must never reach a log.
pub struct RunGuard {
    bus: Bus,
    token: String,
}

impl RunGuard {
    /// The token for the process's environment.
    #[must_use]
    pub fn token(&self) -> &str {
        &self.token
    }
}

impl Drop for RunGuard {
    fn drop(&mut self) {
        locked(&self.bus.0.runs).remove(&self.token);
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Slot {
    Agent,
    Image,
}

/// One of the limited slots; freed on drop.
pub(super) struct Permit {
    bus: Bus,
    slot: Slot,
}

impl Drop for Permit {
    fn drop(&mut self) {
        let mut l = locked(&self.bus.0.limits);
        match self.slot {
            Slot::Agent => l.agents = l.agents.saturating_sub(1),
            Slot::Image => l.images = l.images.saturating_sub(1),
        }
    }
}

/// 128 random bits as lowercase hex (never a word the driver's checks read as a model name).
fn new_token() -> Option<String> {
    use std::fmt::Write as _;
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).ok()?;
    Some(bytes.iter().fold(String::with_capacity(32), |mut s, b| {
        let _ = write!(s, "{b:02x}");
        s
    }))
}

impl Bus {
    /// Registers a run and returns the guard that holds its token.
    #[must_use]
    pub fn register(&self, rec: RunRecord) -> Option<RunGuard> {
        Some(self.register_as(rec, new_token()?))
    }

    /// Registers a run under a token its process already holds.
    fn register_as(&self, rec: RunRecord, token: String) -> RunGuard {
        let (tx, _rx) = watch::channel(());
        locked(&self.0.runs).insert(token.clone(), Entry { rec, gone: tx });
        RunGuard { bus: self.clone(), token }
    }

    /// The record behind a token, and a receiver that closes when the run ends.
    pub(super) fn lookup(&self, token: &str) -> Option<(RunRecord, watch::Receiver<()>)> {
        locked(&self.0.runs).get(token).map(|e| (e.rec.clone(), e.gone.subscribe()))
    }

    /// What a token stands for, and a receiver that closes when the run ends. `None` for a token the app did not
    /// issue (or one whose run is over). The computer feature asks this on every request: its gate decides from
    /// the app's record, never from the request.
    #[must_use]
    pub fn caller(&self, token: &str) -> Option<(RunInfo, watch::Receiver<()>)> {
        self.lookup(token).map(|(rec, gone)| {
            (RunInfo { job_id: rec.job_id, provider_label: super::bus_parse::agent_id(rec.driver).to_owned() }, gone)
        })
    }

    /// How many runs are registered (tests).
    #[must_use]
    pub fn registered(&self) -> usize {
        locked(&self.0.runs).len()
    }

    /// Registers a chat run's process and returns the job to spawn, with its token in the environment. A web
    /// seat is not a process: it is returned as it is.
    #[must_use]
    pub fn attach(&self, job: &Job, ctx: &CallerCtx) -> (Job, Option<RunGuard>) {
        if job.driver == DriverKind::Web {
            return (job.clone(), None);
        }
        let rec = RunRecord {
            job_id: job.job_id.clone(),
            root_job: ctx.root_job.clone(),
            private: ctx.private,
            mode: job.permission_mode,
            driver: job.driver,
            route: ctx.route,
            locked: ctx.locked,
            cwd: job.cwd.clone(),
            settings: ctx.workspace.as_ref().filter(|(dir, _)| *dir == job.cwd).map(|(_, file)| file.clone()),
            depth: 0,
        };
        // A chat whose Claude is still open goes on under the token that process was started with.
        let Some(token) = crate::driver::kept_token(job).or_else(new_token) else {
            return (job.clone(), None);
        };
        let guard = self.register_as(rec, token);
        let mut job = job.clone();
        job.env.push((BUS_ENV.to_owned(), guard.token().to_owned()));
        (job, Some(guard))
    }

    /// Where results for the chat go: the app's event. Set once at start.
    pub fn set_sink(&self, sink: impl Fn(BusResult) + Send + Sync + 'static) {
        *locked(&self.0.sink) = Some(Arc::new(sink));
    }

    /// Sets the sink to an app's `bus://result` event.
    pub fn set_app<R: Runtime>(&self, app: &tauri::AppHandle<R>) {
        let app = app.clone();
        self.set_sink(move |r| {
            if let Err(e) = app.emit(EVENT, r) {
                tracing::debug!("bus: could not emit a result: {e}");
            }
        });
    }

    pub(super) fn emit(&self, mut r: BusResult) -> bool {
        r.text = cap(&r.text, EVENT_TEXT_MAX);
        let sink = locked(&self.0.sink).clone();
        sink.is_some_and(|s| {
            s(r);
            true
        })
    }

    pub(super) fn take(&self, slot: Slot) -> Result<Permit, String> {
        let mut l = locked(&self.0.limits);
        let (used, max, what) = match slot {
            Slot::Agent => (&mut l.agents, MAX_AGENT_RUNS, "two agent runs are going already"),
            Slot::Image => (&mut l.images, 1, "a picture is being made already"),
        };
        if *used >= max {
            return Err(format!("busy: {what}; try again later"));
        }
        *used += 1;
        drop(l);
        Ok(Permit { bus: self.clone(), slot })
    }
}
