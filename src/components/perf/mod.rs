//! perf — the UI's invoke timings, printed to the app's log so a run can be measured from a terminal.
//!
//! The probe (`probe.ts`) wraps the IPC once, keeps a duration × count table per command and sends it
//! here every ten seconds while `localStorage.kunPerf` is `"1"` (or in a dev build). Read it with
//! `RUST_LOG=perf=info pnpm tauri dev`. Nothing is stored and nothing leaves the computer.

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

/// `report` — one flush of the probe's lines, logged under the `perf` target.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
fn report(lines: Vec<String>) {
    for line in lines.iter().take(200) {
        tracing::info!(target: "perf", "{line}");
    }
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("perf").invoke_handler(tauri::generate_handler![report]).build()
}
