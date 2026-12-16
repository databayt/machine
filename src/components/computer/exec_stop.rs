//! Stop: for every run at once, or for one.

use super::{
    backend::Button,
    exec::{Executor, lock},
};

impl Executor {
    /// Stops every run for good (the Stop button, Esc twice): what is going on ends in the middle, nothing more
    /// happens, and a mouse button a run held is let go. Returns how many were running.
    pub(super) fn stop_all(&self) -> usize {
        self.halt(|_| true)
    }

    /// Stops one run for good, also before its first call.
    pub(super) fn stop(&self, token: &str) {
        self.with(token, |_| ());
        self.halt(|t| t == token);
    }

    fn halt(&self, which: impl Fn(&str) -> bool) -> usize {
        let (mut stopped, mut held) = (0, false);
        for (_, s) in lock(&self.sessions).iter_mut().filter(|(t, s)| which(t) && !s.halt.stopped()) {
            s.halt.stop();
            s.full_control = false;
            held |= std::mem::take(&mut s.button_down);
            stopped += 1;
        }
        if held {
            self.let_go();
        }
        stopped
    }

    /// Releases the left button. Harmless when it is up already.
    pub(super) fn let_go(&self) {
        if let Err(e) = self.backend.pointer_button(Button::Left, false) {
            tracing::warn!("computer: could not release the mouse button: {e}");
        }
    }

    pub(super) fn alive(&self, token: &str) -> bool {
        self.bus.caller(token).is_some()
    }
}
