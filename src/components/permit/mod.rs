//! permit — Claude Code's "may I?" answered in the chat: the steps of the modes that ask (`manual`, `acceptEdits`), and in
//! every mode Claude's own questions (`AskUserQuestion`) and its finished plans (`ExitPlanMode`).
//!
//! ```text
//! claude -p --permission-prompt-tool stdio
//!   └─ a `control_request` on its stdout ─▶ driver/pipe.rs ─▶ decide.rs, with the run's token (KUN_BUS_RUN) ─▶ gate.rs
//!        └─ event `permit://ask` ─▶ the card in the running turn (card.tsx) ─▶ permit_answer ─▶ back on its stdin
//! ```
//!
//! No answer is a no: the run ended, the app closed or ten minutes passed. "Always" lasts for this chat only, in memory.
//!
//! An accepted plan goes on in the same turn, in the mode the chat is in (`KUN_AFTER_PLAN`, set by the app for a run that plans).
//!
//! Commands: `permit_open`, `permit_answer`, `permit_reply`, `permit_change`. Events: `permit://ask`, `permit://done`.

mod actions;
mod away;
mod config;
mod decide;
mod gate;
mod rule;
mod types;

use std::sync::{Arc, OnceLock};

pub(crate) use away::{Why, is_arabic, tell};
pub(crate) use config::AFTER_ENV;
pub(crate) use gate::belongs;
pub use types::{Answer, Ask};

use gate::{Gate, Notice};
use tauri::{
    Emitter as _, Manager as _, Runtime,
    plugin::{Builder, TauriPlugin},
};

/// The running app's gate, for the runs that ask over their pipe. A process with no window has none: every step is a no.
static GATE: OnceLock<Arc<Gate>> = OnceLock::new();

/// Asks the person about one step of the run that holds `token`, in the shape Claude Code reads.
pub(crate) async fn decide(token: &str, tool: &str, input: &serde_json::Value, after: Option<&str>) -> serde_json::Value {
    decide::ask(GATE.get().map(AsRef::as_ref), token, tool, input, after).await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("permit")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            let handle = app.clone();
            let notify = move |n: Notice| {
                let sent = match n {
                    Notice::Ask(ask) => {
                        let words = ask.plan.clone().or_else(|| ask.questions.as_ref().map(ToString::to_string));
                        tell(&handle, Why::Asks, is_arabic(&words.unwrap_or_default()));
                        handle.emit(config::EVENT_ASK, ask)
                    }
                    Notice::Done(id) => handle.emit(config::EVENT_DONE, id),
                };
                if let Err(e) = sent {
                    tracing::debug!("permit: could not emit: {e}");
                }
            };
            let gate = Gate::new(crate::door::bus::global().clone(), notify);
            let _ = GATE.set(Arc::clone(&gate));
            app.manage(gate);
            Ok(())
        })
        .build()
}
