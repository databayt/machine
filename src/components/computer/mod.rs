//! computer — native computer use: Kun sees apps and operates them for an agent (`claude`, `opencode`, ...).
//!
//! ```text
//! agent --stdio MCP--> `Kun --mcp computer`   (proxy.rs: no state, no decisions)
//!                          └─ local socket, run token (KUN_BUS_RUN) ─▶ the running Kun app
//!                                 server.rs ─▶ exec.rs (Executor) ─▶ gate.rs rules ─▶ Backend (backend.rs)
//! ```
//!
//! The app decides from its own record, never from the request: the token is looked up in the door bus's run
//! registry (`door::bus::Bus::caller`), the grants live in the app, and the person's yes comes from an
//! `Approver` (a dialog, a later wave; until then everything is refused with "approval UI not wired yet").
//! Deviation from the door's "no socket" rule: a click needs a round trip in milliseconds, which a polled
//! spool folder cannot give. The socket is 0600 in a 0700 folder (a named pipe closed to remote clients on
//! Windows), and a connection proves nothing without a token the app issued.
//!
//! Two tiers. Full screen (`screenshot`, `left_click`, `type`, ...): needs the person's separate yes to full
//! control, and the app in front must be one they allowed before every action, inside batches too. Background
//! (`app_*`): one allowed app's window, aimed at an element or a point, without the pointer or the focus.
//! Before every action `review.rs` looks at what is really there: some go on, some wait for the person's yes
//! (`risk.rs`: send, delete, pay, close, ...), some never happen. Stop ends a run for good (`halt.rs`).
//! Refused in the gate, not asked of the agent: system shortcuts, password fields, macOS Secure Input, Kun's
//! own windows.
//!
//! The OS half is `Backend`. There is `Fake` (tests), `MacBackend` (`macos.rs` and its `macos_*` files: public
//! macOS APIs only), `WinBackend` (`windows.rs` and its `windows_*` files: GDI, `SendInput`, UI Automation),
//! `LinuxBackend` (`linux.rs` and its `linux_*` files: X11 and `AT-SPI`) and `Unsupported`, which answers on any
//! other system. `unsupported::native()` picks one under `#[cfg(target_os)]`.
//!
//! Commands: `computer_status`, `computer_activity`, `computer_stop`. Event: `computer://activity`.

mod actions;
mod approver;
mod args;
mod backend;
mod config;
#[cfg(target_os = "macos")]
pub mod desk;
mod encode;
mod exec;
mod exec_app;
mod exec_full;
mod exec_stop;
#[cfg(test)]
mod fake;
#[cfg(test)]
mod fake_person;
mod gate;
mod halt;
mod person;
mod hands;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
mod macos_act;
#[cfg(target_os = "macos")]
mod macos_apps;
#[cfg(target_os = "macos")]
mod macos_ax;
#[cfg(target_os = "macos")]
mod macos_ax_read;
#[cfg(target_os = "macos")]
mod macos_capture;
#[cfg(target_os = "macos")]
mod macos_hit;
#[cfg(target_os = "macos")]
mod macos_input;
#[cfg(target_os = "macos")]
mod macos_keys;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "linux")]
mod linux_apps;
#[cfg(target_os = "linux")]
mod linux_atspi;
#[cfg(target_os = "linux")]
mod linux_atspi_act;
#[cfg(target_os = "linux")]
mod linux_clip;
#[cfg(any(target_os = "linux", test))]
mod linux_desktop;
#[cfg(any(target_os = "linux", test))]
mod linux_keys;
#[cfg(any(target_os = "linux", test))]
mod linux_mask;
#[cfg(any(target_os = "linux", test))]
mod linux_pixels;
#[cfg(any(target_os = "linux", test))]
mod linux_roles;
#[cfg(any(target_os = "linux", test))]
mod linux_session;
#[cfg(target_os = "linux")]
mod linux_win;
#[cfg(target_os = "linux")]
mod linux_x11;
#[cfg(target_os = "linux")]
mod linux_xinput;
mod protocol;
mod proxy;
mod review;
mod risk;
mod risk_shell;
mod risk_words;
mod risk_words_more;
mod scale;
mod server;
mod tools;
mod tools_app;
mod types;
mod unsupported;
#[cfg(windows)]
mod windows;
#[cfg(windows)]
mod windows_act;
#[cfg(windows)]
mod windows_apps;
#[cfg(windows)]
mod windows_capture;
#[cfg(windows)]
mod windows_clip;
#[cfg(any(windows, target_os = "linux", test))]
mod windows_geom;
#[cfg(windows)]
mod windows_input;
#[cfg(any(windows, test))]
mod windows_keys;
#[cfg(windows)]
mod windows_menu;
#[cfg(windows)]
mod windows_pat;
#[cfg(windows)]
mod windows_proc;
#[cfg(any(windows, test))]
mod windows_roles;
#[cfg(windows)]
mod windows_uia;

use std::sync::Arc;

pub use backend::Permissions;
pub use hands::{Hands, Item};
pub use person::{ANSWER_IN, NO_ANSWER, Person, Question};
pub use risk::Reason;
#[cfg(target_os = "macos")]
pub(crate) use config::OWN_EVENT;
#[cfg(test)]
pub(crate) use hands::TestDesk;
pub use protocol::{Content, ErrorCode, Fail, Request, Response};
pub use proxy::{forward, run_stdio};
pub use types::{Activity, ComputerStatus, SessionView};

use person::Asked;
use config::EVENT;
use exec::Executor;
use tauri::{
    Emitter as _, Manager as _, Runtime,
    plugin::{Builder, TauriPlugin},
};

/// Who answers the questions. Until this is called every answer is no.
pub fn set_person<R: Runtime>(app: &tauri::AppHandle<R>, person: Arc<dyn Person>) {
    if let Some(a) = app.try_state::<Asked>() {
        a.set(person);
    } else {
        tracing::warn!("computer: no approver to give a person to");
    }
}

/// Stops every run for good (Esc twice). Returns how many were running.
pub fn stop_all<R: Runtime>(app: &tauri::AppHandle<R>) -> usize {
    app.try_state::<Arc<Executor>>().map_or(0, |e| e.stop_all())
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("computer")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            let handle = app.clone();
            let sink = move |a: &Activity| {
                if let Err(e) = handle.emit(EVENT, a.clone()) {
                    tracing::debug!("computer: could not emit an activity: {e}");
                }
            };
            let asked = Asked::default();
            app.manage(asked.clone());
            let exec = Executor::new(crate::door::bus::global().clone(), unsupported::native(), Arc::new(asked), sink);
            app.manage(Arc::clone(&exec));
            tauri::async_runtime::spawn(server::run(exec));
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
#[path = "mod_test.rs"]
mod mod_test;
#[cfg(test)]
#[path = "e2e_test.rs"]
mod e2e_tests;

#[cfg(all(test, target_os = "macos"))]
#[path = "macos_test.rs"]
mod macos_tests;

#[cfg(test)]
#[path = "linux_test.rs"]
mod linux_tests;

#[cfg(test)]
#[path = "windows_test.rs"]
mod windows_tests;

#[cfg(test)]
#[path = "wire_test.rs"]
mod wire_tests;
