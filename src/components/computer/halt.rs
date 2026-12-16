//! Stop. One flag per run, raised by the Stop button or Esc twice and never lowered: a stopped run stays stopped, and
//! the next request is a new run. The executor checks it before every action. The OS code, which blocks, reads it
//! through a thread-local the executor sets around the call, so a long text or a held key ends in the middle too and
//! the `Backend` trait needs no extra argument.

use std::{
    cell::RefCell,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread::sleep,
    time::Duration,
};

/// How long a blocking wait may go without looking at the flag.
const SLICE: Duration = Duration::from_millis(20);

/// One run's stop flag. Clones share it.
#[derive(Debug, Clone, Default)]
pub(super) struct Halt(Arc<AtomicBool>);

impl Halt {
    pub(super) fn stop(&self) {
        self.0.store(true, Ordering::SeqCst);
    }

    #[must_use]
    pub(super) fn stopped(&self) -> bool {
        self.0.load(Ordering::SeqCst)
    }

    /// Runs `f` with this flag as the thread's own, for [`stopped`] and [`pause`].
    pub(super) fn scope<T>(&self, f: impl FnOnce() -> T) -> T {
        struct Reset(Option<Halt>);
        impl Drop for Reset {
            fn drop(&mut self) {
                CURRENT.with(|c| *c.borrow_mut() = self.0.take());
            }
        }
        let _reset = Reset(CURRENT.with(|c| c.borrow_mut().replace(self.clone())));
        f()
    }
}

thread_local! {
    static CURRENT: RefCell<Option<Halt>> = const { RefCell::new(None) };
}

/// Whether the run this thread works for has been stopped. False outside a run.
#[must_use]
pub(super) fn stopped() -> bool {
    CURRENT.with(|c| c.borrow().as_ref().is_some_and(Halt::stopped))
}

/// A sleep that ends early when the run is stopped.
pub(super) fn pause(total: Duration) {
    let mut left = total;
    while !left.is_zero() && !stopped() {
        let step = left.min(SLICE);
        sleep(step);
        left -= step;
    }
}

#[cfg(test)]
#[path = "halt_test.rs"]
mod tests;
