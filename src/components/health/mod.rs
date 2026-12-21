//! health — Machine updates itself from GitHub releases.
//!
//! The endpoint (`latest.json` of the newest release) and the minisign public key live in
//! `tauri.conf.json`; the private key signs releases in CI and never enters the repo.
//!
//! On macOS and Linux a new version installs itself in the background (a minute after launch, then
//! every hour): the bundle on disk is replaced and the running app keeps going, so the next launch
//! is the new version. On Windows the installer replaces a
//! running app by closing it, so there the background pass only downloads and verifies the update and
//! keeps it in memory; it installs silently when the person quits (no reopen). Nothing interrupts work.
//! Teammates who never opened the update link stayed on old builds for days (databayt/machine#31). One who never quits the app is covered too: a staged update
//! installs and relaunches by itself once the person is away (`idle.rs`, databayt/machine#142) and opens where
//! they were (`place.rs`). No screen asks for any of it (databayt/machine#293): the Health tab shows the
//! state, and only a failure is worth a notice.
//!
//! A failed update is saved (`last_error.rs`) and shown on the Health tab and in the heartbeat, and a
//! Windows update that was staged but never installed leaves a trace for the next launch
//! (`staged_file.rs`) — databayt/machine#143.

mod actions;
mod busy;
mod check;
mod idle;
mod last_error;
mod place;
mod staged_file;
mod staging;
mod status;
mod tried;
mod types;

pub use busy::{Busy, brief, busy};
pub use idle::{Quiet, idle_relaunch, place_quiet, quiet_start};
pub use staging::{QuitInstall, at_quit, on_run_event};
pub use status::beat;
pub use types::{UpdateInfo, UpdaterError};

use std::time::{Duration, SystemTime};

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

use staging::stage;

const FIRST_PASS: Duration = Duration::from_mins(1);
const EVERY: Duration = Duration::from_hours(1);
/// The pass is due by the clock on the wall, looked at this often: a sleeping computer's timers stand still, so
/// one long sleep would check a laptop only every few days.
const LOOK: Duration = Duration::from_mins(5);

/// Whether the next background pass is due. A clock set back makes it due at once.
fn due(last: SystemTime, now: SystemTime) -> bool {
    now.duration_since(last).map_or(true, |d| d >= EVERY)
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("health")
        .invoke_handler(actions::handler())
        .setup(|app, _| {
            // An update that landed clears its failure; a Windows update the last run staged but never
            // installed is recorded as failed (or, when the app ended before the exit, staged again now).
            last_error::clear_if_landed();
            let stage_now = staged_file::on_launch();
            // Debug builds (tauri dev) never replace themselves with a release bundle.
            if !cfg!(debug_assertions) {
                let staging = app.clone();
                tauri::async_runtime::spawn(async move {
                    if !stage_now {
                        tokio::time::sleep(FIRST_PASS).await;
                    }
                    loop {
                        match stage(&staging).await {
                            Ok(Some(v)) => {
                                tracing::info!("update {v} staged; it runs from the next launch, or once the person is away");
                            }
                            Ok(None) => {}
                            // `stage` has saved the failure (last_error.rs) with the version it was installing.
                            Err(e) => tracing::warn!("background update: {e}"),
                        }
                        let last = SystemTime::now();
                        while !due(last, SystemTime::now()) {
                            tokio::time::sleep(LOOK).await;
                        }
                    }
                });
                // An update that is staged installs by itself once the person is away (idle.rs).
                let idle_app = app.clone();
                tauri::async_runtime::spawn(async move {
                    for nth in 0_u64.. {
                        tokio::time::sleep(idle::EVERY).await;
                        idle::tick(&idle_app, nth).await;
                    }
                });
            }
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
