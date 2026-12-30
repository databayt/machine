//! dive — Kun uses the computer itself: the person asks, Kun looks, thinks, acts and looks again.
//!
//! ```text
//! dive_ask ─▶ instant.rs (one plain command, no planner)
//!         └─▶ session.rs: look ─▶ brain (a warm Claude, no tools) ─▶ line.rs (a command a line) ─▶ act.rs
//!                                          └─ computer::Hands ─▶ review.rs: go, ask the person, or never ─▶ the OS
//! ```
//!
//! The design is freefall's (the model writes short command lines and each runs as it arrives), and how it is done in
//! Rust learned from `DeskDive`; the code is Kun's own. The loop holds no safety rules: it has only [`Hands`], the same
//! guarded tools an agent's run gets, so nothing the planner writes can go around them.
//!
//! A request has no chat that says who may read it, so it counts as private: the person's own signed-in Claude and
//! nothing else sees the screen, unless the person chooses `ChatGPT` as the planner in Settings (`brain_codex.rs`).
//!
//! Hold fn on a Mac and talk (`talk_macos.rs`): the words go to the speech model on this computer and become a
//! request. The pill (`board.rs`, `words.rs`, `pill_macos.rs`) shows what Kun does and asks before anything that
//! matters; the person's own keys and clicks go first, and Esc twice stops it.
//!
//! Off in every release until it has been tried on real desktops: the switch on Settings > Computer (`settings.rs`)
//! works only in a developer's build or with `KUN_DIVE=1`.
//!
//! `Kun --dive-check` (a Mac) asks this computer whether the listener and the pill work: `check_macos.rs`.
//!
//! Commands: `dive_ready`, `dive_ask`, `dive_stop`, `dive_status`, `dive_set`, `dive_planner`, `dive_forget`,
//! `dive_open`. Event:
//! `dive://update`.
//!
//! [`Hands`]: crate::computer::Hands

mod act;
mod actions;
mod board;
mod brain;
mod brain_claude;
mod brain_codex;
#[cfg(target_os = "macos")]
mod check_macos;
mod earlier;
mod instant;
mod line;
mod look;
mod settings;
mod spoken;
#[cfg(all(target_os = "macos", feature = "voice"))]
mod mic;
#[cfg(target_os = "macos")]
mod pill_macos;
mod prompt;
mod session;
#[cfg(any(target_os = "macos", test))]
mod takeover;
#[cfg(all(target_os = "macos", feature = "voice"))]
mod talk_macos;
#[cfg(target_os = "macos")]
mod tap_macos;
#[cfg(debug_assertions)]
mod trial;
mod types;
mod words;

#[cfg(target_os = "macos")]
pub use check_macos::run as check;
pub use spoken::{Spoken, Tell, is_stop, ready, start, stop, warm};
pub use types::{DiveStatus, Grant, LogLine, Notice, Pane, Phase, Planner};

use tauri::{
    Manager as _, Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("dive")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            app.manage(actions::Dive::default());
            #[cfg(all(target_os = "macos", feature = "voice"))]
            if actions::on() {
                talk_macos::start(app);
            }
            #[cfg(debug_assertions)]
            trial::start(app);
            Ok(())
        })
        .build()
}
