//! The busy registry: long work holds a [`Busy`] guard, and the idle relaunch waits until none is held.

use std::{
    sync::{Mutex, PoisonError},
    time::{Duration, Instant},
};

/// After the last guard drops the app still counts as busy for this long, so the gaps inside one piece
/// of work (a voice draft between two passes, a chat turn between two tool calls) never look idle.
const COOLDOWN: Duration = Duration::from_secs(30);

#[derive(Debug)]
struct State {
    held: usize,
    released: Option<Instant>,
}

static STATE: Mutex<State> = Mutex::new(State { held: 0, released: None });

fn state() -> std::sync::MutexGuard<'static, State> {
    STATE.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Held while long work runs (a chat turn, an agent run, a transcription, an install lane, a notes sync).
#[derive(Debug)]
#[must_use = "the work counts as running only while the guard is held"]
pub struct Busy(());

/// Marks work as running until the returned guard drops.
pub fn busy() -> Busy {
    state().held += 1;
    Busy(())
}

impl Drop for Busy {
    fn drop(&mut self) {
        let mut s = state();
        s.held = s.held.saturating_sub(1);
        s.released = Some(Instant::now());
    }
}

/// True while any guard is held, or one was released within the cooldown.
#[must_use]
pub(super) fn is_busy() -> bool {
    let s = state();
    s.held > 0 || s.released.is_some_and(|at| at.elapsed() < COOLDOWN)
}
