//! door — a spool folder other programs on this computer drop a question into; Machine asks a web seat and
//! writes the answer back. No socket, no new port: files and renames only.
//!
//! ```text
//! ~/.kun/machine/door/            (KUN_DOOR_DIR overrides)
//!   alive            {"pid", "at"}  rewritten every 10 s while the app runs
//!   in/<uuid>.json   {id, seat, prompt, created_at}   a client writes <uuid>.tmp, then renames
//!   work/<uuid>.json                                   Machine claims by renaming here
//!   out/<uuid>.json  {id, ok, text?, error?}           written as .tmp, then renamed
//! ```
//!
//! A request runs through `web::run_seat`, so the seat's guardrails (one ask at a time, the 45 s gap, the
//! timeouts, `login:` / `limit:` messages) are the web feature's and are not repeated. Requests of one seat
//! run one after another, oldest first; different seats run side by side. At start, a `work/` file older
//! than five minutes was cut off by a quit: it gets an `interrupted` answer. Files are owner-only on unix.
//!
//! Command: `door_status`. The plugin starts the door once, at app setup.

pub mod bus;
mod actions;
mod asker;
mod bus_hands;
mod bus_pack;
mod bus_parse;
mod bus_picture;
mod bus_registry;
mod bus_rules;
mod bus_run;
mod bus_types;
mod config;
mod files;
mod panel;
mod queries;
mod serve;
mod types;
mod validation;

pub use config::{BUS_VERSION, STALE_AFTER};
pub use files::{claim, clean_stale, ensure_dirs, write_out};
pub use queries::{alive_text, reply_from, resolve_dir, stale_work};
pub use serve::{Work, take_requests, take_work};
pub use types::{DoorStatus, Reply, Request};
pub use validation::{parse_request, request_stem, valid_id};

use files::sub;
use queries::door_dir;
use serve::start;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("door")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            bus::global().set_app(app);
            start();
            Ok(())
        })
        .on_event(|_app, event| {
            // A quit takes the heartbeat with it, so a client sees a closed door at once.
            if matches!(event, tauri::RunEvent::Exit)
                && let Some(dir) = door_dir()
            {
                let _ = std::fs::remove_file(sub(&dir, "alive"));
            }
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
