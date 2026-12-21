//! terminal — shells (and the agent launchers inside them) living in Rust, shown by any view.
//!
//! A session is a login interactive zsh in a pty. "+" opens a plain `Local` shell; a launcher
//! (an id in kun's `launchers.json`: `c`, `a`, `o`, `h`, `f`, …) opens a shell that runs that
//! launcher first and falls back to the prompt when it quits. The page never sends a command
//! string: Rust looks the program up, quotes it, and starts it through `/bin/zsh -l -i` so `PATH`
//! and `~/.claude/.env` load even when the app was launched from Finder.
//!
//! Sessions are a registry here, not React state: id, name, lane, cwd, created, alive, and a
//! bounded scrollback ring (oldest bytes dropped). Leaving the page leaves the ptys running, and a
//! second window attaches to the same ones: `terminal_attach` returns the scrollback and the byte
//! count it covers, and `terminal://data/<id>` chunks carry their own end offset so a view can
//! replay, then follow live without a gap or a repeat.
//!
//! A conversation can be carried into a code agent: `terminal_save_context` writes the text to a
//! file under `<machine dir>/handoff/`, and `terminal_open` with that path starts the agent with ONE
//! fixed sentence (made here, never by the page) that names the file. The text itself never touches
//! a command line: it is web content, and the launchers run with permissions bypassed.
//!
//! A readiness fix that needs a terminal runs here too: `terminal_run_fix` takes the fix's kind and id,
//! rebuilds the line in Rust and types it into a new local session. No other app's terminal is opened.
//!
//! The terminal can leave the page for a window of its own (`window.rs`): one view at a time draws the
//! sessions, and [`TerminalList::window`] tells the page to let go while that window is open.
//!
//! Commands: `terminal_lanes`, `terminal_save_context`, `terminal_list`, `terminal_open`, `terminal_run_fix`, `terminal_attach`,
//! `terminal_write`, `terminal_resize`, `terminal_close`, `terminal_close_others`,
//! `terminal_rename`, `terminal_set_active`, `terminal_fullscreen`, `terminal_window_open`, `terminal_window_close`. Events: `terminal://sessions` (the list, whenever it changes),
//! `terminal://data/<id>` ([`TerminalChunk`]), `terminal://exit/<id>` (exit code or null).
//! The pure part (`plan`, `shell_quote`, [`Registry`], [`Ring`]) is tested in `mod_test.rs`.

mod actions;
mod brief;
mod config;
mod context;
mod fix;
mod plan;
mod registry;
mod session;
mod shell;
mod types;
mod validation;
mod window;

pub use registry::Terminals;
pub(crate) use window::LABEL as WINDOW;
pub(crate) use shell::{bash_program, git_dirs, ps_quote};
pub use types::{Attached, SessionInfo, TerminalChunk, TerminalError, TerminalLane, TerminalList};

use tauri::{
    Manager, Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("terminal")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            app.manage(Terminals::default());
            Ok(())
        })
        .on_event(|app, event| match event {
            tauri::RunEvent::WindowEvent { label, event, .. } => window::on_window_event(app, label, event),
            tauri::RunEvent::Exit => {
                if let Some(t) = app.try_state::<Terminals>() {
                    t.close_all();
                }
            }
            _ => {}
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
