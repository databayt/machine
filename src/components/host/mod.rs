//! host — the computer the agents run on: keep it awake during a turn, and say when it is in trouble.
//!
//! `awake()` (awake.rs) holds a reference-counted "no idle sleep" assertion while any chat turn runs.
//! `host_notice` (assess.rs, probe.rs) is polled by the UI every minute: low disk, memory pressure or
//! a low battery, all in one notice that names the heaviest agent when memory is the problem.

mod assess;
mod awake;
mod probe;
mod types;

pub use awake::{Awake, awake};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

use types::{AwakeState, HostNotice};

/// `host_notice` — what is wrong with this computer right now (empty `problems` when nothing).
#[tauri::command]
async fn host_notice() -> HostNotice {
    tokio::task::spawn_blocking(probe::notice).await.unwrap_or_default()
}

/// `host_awake` — how many turns hold the Mac awake.
#[tauri::command]
#[allow(clippy::cast_possible_truncation)]
fn host_awake() -> AwakeState {
    let (turns, holding) = awake::state();
    AwakeState { turns: turns as u32, holding }
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("host").invoke_handler(tauri::generate_handler![host_notice, host_awake]).build()
}

#[cfg(test)]
mod assess_test;
#[cfg(test)]
mod awake_test;
