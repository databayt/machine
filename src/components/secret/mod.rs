//! secret — a private card for a key, so an agent never has to ask for one in chat.
//!
//! ```text
//! agent --stdio MCP--> `Kun --mcp secret`   (proxy.rs: no state, no decisions; tool `request_secret`)
//!                          └─ local socket, run token (KUN_BUS_RUN) ─▶ the running Kun app
//!                                 server.rs ─▶ gate.rs ─▶ event `secret://ask` ─▶ the card (content.tsx, in the shell)
//!                                 secret_answer (the card) ─▶ store.rs ─▶ OS keychain (`-s <name> -a kun`)
//! ```
//!
//! Same door as `computer`: the token is looked up in the bus's run registry, so only a run Kun started can ask.
//! The value travels one way: card → `secret_answer` → keychain (stdin of `security -i`, never argv). The tool
//! result is `{saved, name, read_with}` or `{declined}`; no result, event, log line or file holds the value, and
//! the buffer is overwritten once written. Ten minutes without an answer is a decline.
//!
//! Registration is the same step as `memory` and `computer`: `claude mcp add secret -- <Kun binary> --mcp secret`
//! (or `{"command": "<Kun binary>", "args": ["--mcp", "secret"]}` in a run's `.mcp.json`).
//!
//! Commands: `secret_open`, `secret_answer`. Events: `secret://ask`, `secret://done`.

mod actions;
mod config;
mod gate;
mod proxy;
pub(crate) mod server;
mod store;
mod tools;
mod types;
mod validation;

use std::sync::Arc;

pub use proxy::{forward, run_stdio};
pub use types::Ask;

use gate::{Gate, Notice};
use tauri::{
    Emitter as _, Manager as _, Runtime,
    plugin::{Builder, TauriPlugin},
};

/// Overwrites a string's bytes before it is freed. Best effort (no `zeroize` dependency): the copies the webview
/// and the IPC layer hold are out of reach.
pub(super) fn wipe(secret: String) {
    let mut bytes = secret.into_bytes();
    bytes.fill(0);
    std::hint::black_box(&bytes);
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("secret")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            let handle = app.clone();
            let notify = move |n: Notice| {
                let sent = match n {
                    Notice::Ask(ask) => {
                        // A card in a hidden window helps nobody; show it without taking the focus.
                        if let Some(w) = handle.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.unminimize();
                        }
                        handle.emit(config::EVENT_ASK, ask)
                    }
                    Notice::Done(id) => handle.emit(config::EVENT_DONE, id),
                };
                if let Err(e) = sent {
                    tracing::debug!("secret: could not emit: {e}");
                }
            };
            let gate = Gate::new(crate::door::bus::global().clone(), Arc::new(store::OsStore), notify);
            app.manage(Arc::clone(&gate));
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
#[path = "validation_test.rs"]
mod validation_tests;
#[cfg(test)]
#[path = "gate_test.rs"]
mod gate_tests;
