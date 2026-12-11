//! peers — sessions that see each other: tagged, read and messaged by one another, and aware of who else is live.
//!
//! ```text
//! agent --stdio MCP--> `Kun --mcp peers`   (proxy.rs: no state; tools session_list/read/send/wait)
//!                          └─ local socket, run token (KUN_BUS_RUN) ─▶ the running Kun app
//!                                 server.rs ─▶ gate.rs ─▶ scan.rs (sessions.json + ~/.claude/projects) / read.rs (carry_pure)
//!                                 session_send ─▶ event `peers://send` {id, text} ─▶ the chat's queue
//! ```
//!
//! Same door as `secret` and `computer`: the token is looked up in the bus's run registry, so only a run Kun
//! started can call. A private session (a chat that cited a CRM record) is never listed, read, sent to or waited
//! on, and a refusal reads the same as "no such session". Reading is budgeted text from `chat::carry_pure`, never
//! raw JSON. Sending works only for sessions Machine recorded; a terminal session is read-only.
//!
//! Awareness: [`awareness_flags`] gives a Claude-lane turn a note of the other live sessions in its repo
//! (`--append-system-prompt`, at most 600 characters), so parallel sessions on one checkout do not collide.
//!
//! Registration is the same step as `secret`: `claude mcp add peers -- <Kun binary> --mcp peers`.
//!
//! Command: `peers_list`. Event: `peers://send`.

mod actions;
mod aware;
mod config;
mod gate;
mod proxy;
mod read;
mod scan;
mod server;
mod tools;
mod types;

use std::time::Duration;

pub use aware::{awareness, awareness_flags};
pub use proxy::run_stdio;
pub use types::{Peer, SendNotice};

use tauri::{
    Emitter as _, Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("peers")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            let Some(dirs) = scan::Dirs::real() else { return Ok(()) };
            let handle = app.clone();
            let notify = move |n: SendNotice| {
                if let Err(e) = handle.emit(config::EVENT_SEND, n) {
                    tracing::debug!("peers: could not emit: {e}");
                }
            };
            let gate = gate::Gate::new(crate::door::bus::global().clone(), dirs, notify, Duration::from_millis(config::WAIT_POLL_MS));
            tauri::async_runtime::spawn(server::run(gate));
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

#[cfg(test)]
#[path = "gate_test.rs"]
mod gate_tests;
