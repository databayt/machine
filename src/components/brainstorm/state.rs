use std::{
    collections::HashMap,
    sync::{Arc, LazyLock, Mutex, OnceLock, PoisonError},
    time::{Duration, Instant},
};

use super::{
    backend::Backend,
    config::MIN_GAP,
    settle::gap_wait,
    types::WebError,
};

#[derive(Default)]
pub(super) struct Shared {
    /// The seat the Brainstorm page is showing right now.
    pub(super) visible: Option<String>,
    pub(super) seats: HashMap<String, SeatRun>,
}

#[derive(Default)]
pub(super) struct SeatRun {
    pub(super) busy: bool,
    pub(super) last_start: Option<Instant>,
}

static STATE: LazyLock<Mutex<Shared>> = LazyLock::new(|| Mutex::new(Shared::default()));
pub(super) static BACKEND: OnceLock<Arc<dyn Backend>> = OnceLock::new();

pub(super) fn state() -> std::sync::MutexGuard<'static, Shared> {
    STATE.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Holds a seat for one ask; dropping it (however the ask ends, or is cancelled) frees the seat.
pub(super) struct SeatGuard {
    id: String,
    pub(super) wait: Duration,
}

impl SeatGuard {
    /// Takes the seat, or says it is busy. `wait` is how long the ask must still hold off for the min gap.
    pub(super) fn take(id: &str, now: Instant) -> Result<Self, WebError> {
        Self::take_with(id, now, MIN_GAP)
    }

    /// [`Self::take`] with its own gap (a thread's turn waits less than a script's ask).
    pub(super) fn take_with(id: &str, now: Instant, gap: Duration) -> Result<Self, WebError> {
        let mut s = state();
        let run = s.seats.entry(id.to_owned()).or_default();
        if run.busy {
            return Err(WebError::Busy(id.to_owned()));
        }
        run.busy = true;
        Ok(Self { id: id.to_owned(), wait: gap_wait(run.last_start, now, gap) })
    }
}

impl Drop for SeatGuard {
    fn drop(&mut self) {
        if let Some(run) = state().seats.get_mut(&self.id) {
            run.busy = false;
        }
    }
}

pub(super) fn is_visible(id: &str) -> bool {
    state().visible.as_deref() == Some(id)
}

pub(super) fn backend() -> Result<Arc<dyn Backend>, WebError> {
    BACKEND.get().cloned().ok_or(WebError::NoBackend)
}
