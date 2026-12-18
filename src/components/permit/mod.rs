//! permit — Claude Code's "may I?" answered in the chat: the steps of the modes that ask (`manual`, `acceptEdits`), and in
//! every mode Claude's own questions (`AskUserQuestion`) and its finished plans (`ExitPlanMode`).
//!
//! ```text
//! claude -p --permission-prompt-tool mcp__permit__ask
//!   └─ stdio MCP ─▶ `Kun --mcp permit`   (proxy.rs: no decisions)
//!                      └─ local socket, run token (KUN_BUS_RUN) ─▶ the running app: gate.rs
//!                             └─ event `permit://ask` ─▶ the card in the running turn (card.tsx) ─▶ permit_answer
//! ```
//!
//! No answer is a no: the run ended, the app closed or ten minutes passed. "Always" lasts for this chat only, in memory.
//!
//! An accepted plan goes on in the same turn, in the mode the chat is in (`KUN_AFTER_PLAN`, set by the app for a run that plans).
//!
//! Commands: `permit_open`, `permit_answer`, `permit_reply`, `permit_change`. Events: `permit://ask`, `permit://done`.

mod actions;
mod config;
mod gate;
mod proxy;
mod rule;
mod types;

use std::sync::Arc;

pub(crate) use config::{AFTER_ENV, PROMPT_TOOL};
pub(crate) use gate::belongs;
pub use proxy::run_stdio;
pub use types::{Answer, Ask};

use gate::{Gate, Notice};
use tauri::{
    Emitter as _, Manager as _, Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("permit")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            let handle = app.clone();
            let notify = move |n: Notice| {
                let sent = match n {
                    Notice::Ask(ask) => {
                        // The run waits for a person: the dock icon says so, and no focus is taken.
                        if let Some(w) = handle.get_webview_window("main").filter(|w| !w.is_focused().unwrap_or(true)) {
                            let _ = w.request_user_attention(Some(tauri::UserAttentionType::Informational));
                        }
                        handle.emit(config::EVENT_ASK, ask)
                    }
                    Notice::Done(id) => handle.emit(config::EVENT_DONE, id),
                };
                if let Err(e) = sent {
                    tracing::debug!("permit: could not emit: {e}");
                }
            };
            let gate = Gate::new(crate::door::bus::global().clone(), notify);
            app.manage(Arc::clone(&gate));
            tauri::async_runtime::spawn(async move {
                if let Some(path) = config::socket_path() {
                    crate::secret::server::serve(gate, &path).await;
                }
            });
            Ok(())
        })
        .on_event(|_app, event| {
            if matches!(event, tauri::RunEvent::Exit)
                && let Some(path) = config::socket_path()
            {
                let _ = std::fs::remove_file(path);
            }
        })
        .build()
}
