//! The one session that is current: starting a session cancels the one before it, and audio for
//! a session that is no longer current is dropped.

use std::sync::{
    Arc, Mutex,
    atomic::{AtomicU32, Ordering},
};

use super::SessionHandle;

/// The one session that is current, and its handle. Starting a session cancels the one before it.
pub struct Slot {
    active: Arc<AtomicU32>,
    current: Mutex<Option<(u32, SessionHandle)>>,
}

impl Default for Slot {
    fn default() -> Self {
        Self { active: Arc::new(AtomicU32::new(0)), current: Mutex::new(None) }
    }
}

impl Slot {
    /// Cancels the current session, gives the next id and builds the new session with it.
    pub fn start(&self, build: impl FnOnce(u32, Arc<AtomicU32>) -> SessionHandle) -> u32 {
        let id = self.active.fetch_add(1, Ordering::AcqRel) + 1;
        let handle = build(id, Arc::clone(&self.active));
        if let Ok(mut cur) = self.current.lock()
            && let Some((_, old)) = cur.replace((id, handle))
        {
            old.cancel();
        }
        id
    }

    fn with(&self, id: u32, f: impl FnOnce(&SessionHandle)) {
        if let Ok(cur) = self.current.lock()
            && let Some((cur_id, h)) = cur.as_ref()
            && *cur_id == id
        {
            f(h);
        }
    }

    /// Audio for session `id`; dropped when that session is no longer current.
    pub fn feed(&self, id: u32, pcm: Vec<f32>) {
        self.with(id, |h| h.feed(pcm));
    }

    pub fn stop(&self, id: u32) {
        self.with(id, SessionHandle::stop);
    }

    pub fn cancel(&self, id: u32) {
        self.with(id, SessionHandle::cancel);
    }
}
