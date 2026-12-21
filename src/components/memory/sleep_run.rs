//! When the sleep pass runs by itself: at most once in 24 hours, on AC power, after ten minutes without a key or a
//! click. A tick every ten minutes looks at the clock, the stamp file (`sleep.stamp` in the memory folder), the power
//! and the idle time. macOS asks `pmset` and `ioreg`; any other system counts as on AC and idle.

use std::{path::{Path, PathBuf}, time::Duration};

use super::{files::now, sleep::sleep_locked, sources::memory_root};

/// The pass runs at most this often (seconds).
pub const EVERY_SECS: i64 = 86_400;
/// No input for this long counts as idle (seconds).
pub const IDLE_SECS: u64 = 600;
const TICK: Duration = Duration::from_mins(10);
/// The first look comes a while after launch, so the pass never competes with the start.
const FIRST: Duration = Duration::from_mins(2);

/// Whether a day has passed since the last pass (or there never was one).
#[must_use]
pub fn due(last: Option<i64>, now: i64) -> bool {
    last.is_none_or(|t| now - t >= EVERY_SECS)
}

/// The time of the last pass, from the stamp file.
#[must_use]
pub fn last_run(root: &Path) -> Option<i64> {
    std::fs::read_to_string(root.join("sleep.stamp")).ok()?.trim().parse().ok()
}

fn stamp(root: &Path, at: i64) {
    if let Err(e) = std::fs::write(root.join("sleep.stamp"), at.to_string()) {
        tracing::debug!("memory: could not write the sleep stamp: {e}");
    }
}

/// `pmset -g batt` says which source the computer draws from: `'AC Power'` or `'Battery Power'`.
#[must_use]
pub fn parse_on_ac(pmset: &str) -> bool {
    !pmset.contains("Battery Power")
}

/// `ioreg -c IOHIDSystem` has `"HIDIdleTime" = <nanoseconds>`; the idle time in seconds.
#[must_use]
pub fn parse_idle_secs(ioreg: &str) -> Option<u64> {
    let rest = ioreg.split("\"HIDIdleTime\"").nth(1)?;
    let digits: String = rest.trim_start_matches([' ', '=']).chars().take_while(char::is_ascii_digit).collect();
    digits.parse::<u64>().ok().map(|ns| ns / 1_000_000_000)
}

#[cfg(target_os = "macos")]
fn run(program: &str, args: &[&str]) -> Option<String> {
    let out = std::process::Command::new(program).args(args).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// Whether the computer draws from the wall.
#[must_use]
pub fn on_ac() -> bool {
    #[cfg(target_os = "macos")]
    {
        run("pmset", &["-g", "batt"]).is_none_or(|o| parse_on_ac(&o))
    }
    #[cfg(not(target_os = "macos"))]
    {
        true
    }
}

/// Seconds since the last key or click; very large when unknown.
#[must_use]
pub fn idle_secs() -> u64 {
    #[cfg(target_os = "macos")]
    {
        run("ioreg", &["-c", "IOHIDSystem", "-d", "4"]).and_then(|o| parse_idle_secs(&o)).unwrap_or(u64::MAX)
    }
    #[cfg(not(target_os = "macos"))]
    {
        u64::MAX
    }
}

/// One look: runs the pass when it is due, the power is on and the computer is idle. Returns whether it ran.
pub async fn tick(root: PathBuf) -> bool {
    let at = now();
    if !due(last_run(&root), at) {
        return false;
    }
    let ready = tauri::async_runtime::spawn_blocking(|| on_ac() && idle_secs() >= IDLE_SECS).await.unwrap_or(false);
    if !ready {
        return false;
    }
    let _busy = crate::health::brief(); // both wait for an idle computer: the silent update goes second
    // Stamped before the run: a pass that fails is tried again tomorrow, not every ten minutes.
    stamp(&root, at);
    let report = tauri::async_runtime::spawn_blocking(move || sleep_locked(&root, at, false)).await;
    match report {
        Ok(Ok(r)) => tracing::info!("memory: sleep pass done, {} actions", r.actions.len()),
        Ok(Err(e)) => tracing::warn!("memory: sleep pass failed: {e}"),
        Err(e) => tracing::warn!("memory: sleep pass did not finish: {e}"),
    }
    true
}

/// The task the memory plugin starts: a look every ten minutes, for as long as the app runs.
pub async fn supervise() {
    let Some(root) = memory_root() else { return };
    tokio::time::sleep(FIRST).await;
    loop {
        tick(root.clone()).await;
        tokio::time::sleep(TICK).await;
    }
}

#[cfg(test)]
#[path = "sleep_run_test.rs"]
mod tests;
