//! The keep-awake hold: while any agent turn runs, macOS may not idle-sleep the Mac.
//!
//! Reference-counted: the first [`Awake`] starts `caffeinate -i -w <our pid>` (a "prevent idle system
//! sleep" assertion, the same one `IOPMAssertionCreateWithName` takes), the last one to drop kills it.
//! `-w` makes caffeinate exit when this process does, so a crash or a kill never leaves the Mac awake.
//! Display sleep is not held, and other platforms do nothing.

use std::{
    process::Child,
    sync::{Mutex, MutexGuard, PoisonError},
};

/// The count and the handle of whatever holds the assertion.
#[derive(Debug)]
pub(super) struct Gate<H> {
    held: usize,
    handle: Option<H>,
}

impl<H> Gate<H> {
    pub(super) const fn new() -> Self {
        Self { held: 0, handle: None }
    }

    /// One more turn. `start` runs when nothing holds the assertion yet (also after a lost handle).
    pub(super) fn acquire(&mut self, start: impl FnOnce() -> Option<H>) {
        self.held += 1;
        if self.handle.is_none() {
            self.handle = start();
        }
    }

    /// One turn less. `stop` runs on the last one.
    pub(super) fn release(&mut self, stop: impl FnOnce(H)) {
        self.held = self.held.saturating_sub(1);
        if self.held == 0
            && let Some(h) = self.handle.take()
        {
            stop(h);
        }
    }

    pub(super) const fn held(&self) -> usize {
        self.held
    }

    pub(super) const fn holding(&self) -> bool {
        self.handle.is_some()
    }
}

static GATE: Mutex<Gate<Child>> = Mutex::new(Gate::new());

fn gate() -> MutexGuard<'static, Gate<Child>> {
    GATE.lock().unwrap_or_else(PoisonError::into_inner)
}

#[cfg(target_os = "macos")]
fn start() -> Option<Child> {
    match std::process::Command::new("/usr/bin/caffeinate")
        .args(["-i", "-w", &std::process::id().to_string()])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
    {
        Ok(child) => Some(child),
        Err(e) => {
            tracing::warn!("keep awake: caffeinate did not start: {e}");
            None
        }
    }
}

#[cfg(not(target_os = "macos"))]
const fn start() -> Option<Child> {
    None
}

fn stop(mut child: Child) {
    let _ = child.kill();
    let _ = child.wait();
}

/// Held while an agent turn runs; dropping it gives the turn's share of the assertion back.
#[derive(Debug)]
#[must_use = "the Mac may sleep as soon as the guard drops"]
pub struct Awake(());

/// Takes a share of the keep-awake assertion until the returned guard drops.
pub fn awake() -> Awake {
    gate().acquire(start);
    Awake(())
}

impl Drop for Awake {
    fn drop(&mut self) {
        gate().release(stop);
    }
}

/// How many turns hold the assertion right now, and whether the OS-level hold exists.
#[must_use]
pub(super) fn state() -> (usize, bool) {
    let g = gate();
    (g.held(), g.holding())
}
