//! points — the Points view's one read: kun's `ledger.mjs summary --json`.
//!
//! The script asks GitHub (through `gh`) for the issues people closed and answers with the points of the current sprint, the
//! current month and all time. It runs with no shell, every argument one vector entry, and only a script under
//! `<kun>/.claude/scripts` is allowed. Any failure is one readable line, never a panic: the view shows it muted.

use std::{
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};

use serde::Serialize;
use serde_json::Value;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use tokio::process::Command;

use crate::pack::{self, health};

/// The script, relative to kun's checkout.
pub const SCRIPT: &str = ".claude/scripts/ledger.mjs";
/// The only folder the script may live in.
const SCRIPTS_DIR: &str = ".claude/scripts";
/// GitHub is asked a page at a time, a month at a time: the first run can take a while.
pub const TIMEOUT: Duration = Duration::from_secs(45);

#[derive(Debug, thiserror::Error)]
pub enum PointsError {
    #[error("{0}")]
    Run(String),
}

impl Serialize for PointsError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// The command line: `node <kun>/.claude/scripts/ledger.mjs summary --json`.
#[must_use]
pub fn summary_argv(kun: &Path) -> Vec<String> {
    vec![
        "node".to_owned(),
        kun.join(SCRIPT).display().to_string(),
        "summary".to_owned(),
        "--json".to_owned(),
    ]
}

/// The script's answer as an object. Empty output, garbage and anything but an object are errors.
///
/// # Errors
/// One line saying what was wrong with the answer.
pub fn parse_summary(out: &str) -> Result<Value, PointsError> {
    let text = out.trim();
    if text.is_empty() {
        return Err(PointsError::Run("the points script printed nothing".to_owned()));
    }
    match serde_json::from_str::<Value>(text) {
        Ok(v) if v.is_object() => Ok(v),
        Ok(_) => Err(PointsError::Run("the points script did not answer with a summary".to_owned())),
        Err(_) => Err(PointsError::Run("the points script's answer could not be read".to_owned())),
    }
}

/// The last non-empty line of the script's stderr, for a failed run.
fn last_line(err: &[u8]) -> String {
    String::from_utf8_lossy(err)
        .lines()
        .rev()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("no output")
        .to_owned()
}

/// Runs the summary with `node` and `gh` found on the GUI-safe search dirs (a Finder-launched app has a bare PATH).
async fn run_in(kun: &Path, home: &Path, timeout: Duration) -> Result<String, PointsError> {
    let checked = health::safe_argv_under(&summary_argv(kun), home, &[kun.join(SCRIPTS_DIR)]).map_err(PointsError::Run)?;
    let dirs = crate::driver::search_dirs();
    let node = dirs
        .iter()
        .map(|d| d.join("node"))
        .find(|p| p.is_file())
        .ok_or_else(|| PointsError::Run("node was not found on this computer".to_owned()))?;
    let mut cmd = crate::quiet::hidden(Command::new(node));
    cmd.args(&checked[1..])
        .current_dir(home)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    if let Ok(path) = std::env::join_paths(&dirs) {
        cmd.env("PATH", path);
    }
    let out = tokio::time::timeout(timeout, cmd.output())
        .await
        .map_err(|_| PointsError::Run(format!("the points took more than {} s", timeout.as_secs())))?
        .map_err(|e| PointsError::Run(format!("could not run the points script: {e}")))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        Err(PointsError::Run(last_line(&out.stderr)))
    }
}

fn dirs_of() -> Result<(PathBuf, PathBuf), PointsError> {
    let kun = pack::kun_dir().map_err(|e| PointsError::Run(e.to_string()))?;
    let home = dirs::home_dir().ok_or_else(|| PointsError::Run("could not find the home folder".to_owned()))?;
    Ok((kun, home))
}

/// `points_summary` — this sprint, this month and all time, per person (points only, never money).
#[tauri::command]
async fn points_summary() -> Result<Value, PointsError> {
    let (kun, home) = dirs_of()?;
    parse_summary(&run_in(&kun, &home, TIMEOUT).await?)
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("points")
        .invoke_handler(tauri::generate_handler![points_summary])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
