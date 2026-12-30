//! What a live conversation asks of `dive` (`voice/doer.rs`): start this request, stop it, and tell the voice how it goes.
//! The rules are the ones of a typed or a held-fn request: off is off, and every question still waits for the person's
//! own click on the pill. A spoken "yes" is never an answer, because an open microphone hears the whole room.

use std::sync::{Arc, atomic::Ordering};

use tauri::{AppHandle, Manager as _, Runtime};

use super::{actions::{self, Dive}, settings, types::Phase};

/// News of a request, for the voice.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Spoken {
    /// The pill waits for the person's yes.
    Asks,
    /// It is over. The text may hold what was on the screen.
    End(Phase, String),
}

pub type Tell = Arc<dyn Fn(Spoken) + Send + Sync>;

/// A request can start now: the switch is on, and where Kun must hear Esc, it does.
#[must_use]
pub fn ready<R: Runtime>(app: &AppHandle<R>) -> bool {
    actions::on() && app.try_state::<Dive>().is_some_and(|d| !settings::needs_ear() || d.listening.load(Ordering::SeqCst))
}

/// Starts a planner ahead, so the first request of a conversation is quick. Nothing when computer use is off.
pub fn warm<R: Runtime>(app: &AppHandle<R>) {
    if !ready(app) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = app.state::<Dive>().ready().await {
            tracing::debug!("dive: no planner ahead of the voice: {e}");
        }
    });
}

/// Starts a request with the person's own words; `tell` hears how it goes.
///
/// # Errors
/// Why it cannot start.
pub fn start<R: Runtime>(app: &AppHandle<R>, text: &str, tell: Tell) -> Result<(), String> {
    actions::request_told(app, text, Some(tell)).map(|_| ())
}

/// Stops the request that runs. Whether there was one.
pub fn stop<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.state::<Dive>().stop()
}

/// Whether the whole phrase tells Kun to stop.
#[must_use]
pub fn is_stop(text: &str) -> bool {
    super::instant::is_stop(text)
}
