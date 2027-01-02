//! The one door to the clone: `node scripts/loop.mjs …`, run in the clone, one line of JSON back.

use std::{
    path::{Path, PathBuf},
    time::Duration,
};

use serde_json::Value;
use tokio::process::Command;

use super::types::LoopError;
use crate::{
    door::bus,
    driver,
    pack::{guest, health},
    profile,
};

/// The department whose loop this is.
const DEPT: &str = "studio";
const SCRIPT: &str = "loop.mjs";
/// The script reads files and answers in about a second; the first run after a pull is slower.
pub(super) const QUICK: Duration = Duration::from_mins(1);
/// A film is cut in about a minute.
pub(super) const RENDER: Duration = Duration::from_mins(20);

/// The clone, when this person may use the repo and it is ready to run.
fn clone_dir() -> Result<PathBuf, LoopError> {
    let repo = guest::repo_of_department(DEPT).ok_or(LoopError::NoClone)?;
    let who = profile::current().map_err(|e| LoopError::Said(e.to_string()))?;
    if !profile::repo_allowed(&who.profile, repo) {
        return Err(LoopError::NoAccess);
    }
    ready(&guest::clone_of(repo).ok_or(LoopError::NoClone)?)
}

/// Whether a clone can run the loop: it has the script, and its packages are installed.
pub(super) fn ready(clone: &Path) -> Result<PathBuf, LoopError> {
    if !clone.join("scripts").join(SCRIPT).is_file() {
        return Err(LoopError::OldClone);
    }
    if !clone.join("node_modules").join("vite").is_dir() {
        return Err(LoopError::NotInstalled);
    }
    Ok(clone.to_path_buf())
}

/// The clone's own name for the folder of its runs; set it to give a rehearsal a folder of its own.
const ROOT_VAR: &str = "SAJIYAH_LOOP_DIR";

/// Where the runs are kept. The clone is told, so both sides always mean the same folder.
pub(super) fn root() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os(ROOT_VAR).filter(|d| !d.is_empty()) {
        return Some(PathBuf::from(dir));
    }
    let repo = guest::repo_of_department(DEPT)?;
    Some(dirs::home_dir()?.join("media").join(repo).join("loop"))
}

/// Runs the script. It ends with this future, and so does everything it started.
pub(super) async fn run(args: Vec<String>, limit: Duration) -> Result<Value, LoopError> {
    run_with(args, "", limit).await
}

/// The same with `input` on its standard input: free words go there and never on the command line.
pub(super) async fn run_with(args: Vec<String>, input: &str, limit: Duration) -> Result<Value, LoopError> {
    let clone = tokio::task::spawn_blocking(clone_dir).await.map_err(|e| LoopError::Said(e.to_string()))??;
    let _busy = crate::health::brief();
    let home = dirs::home_dir().ok_or(LoopError::NoClone)?;
    let scripts = clone.join("scripts");
    let mut command = vec!["node".to_owned(), scripts.join(SCRIPT).display().to_string()];
    command.extend(args);
    let command = health::safe_argv_under(&command, &home, &[scripts]).map_err(LoopError::Said)?;
    let dirs = driver::search_dirs();
    let node = driver::find_node(&dirs).ok_or(LoopError::NoNode)?;
    let mut cmd = crate::quiet::hidden(Command::new(node));
    cmd.args(&command[1..]).current_dir(&clone).env("PATH", driver::run_path(&dirs));
    if let Some(root) = root() {
        cmd.env(ROOT_VAR, root);
    }
    let out = bus::run_script(cmd, input, limit).await.map_err(|_| LoopError::Said(format!("the loop's script took longer than {} s", limit.as_secs())))?;
    read(&out.stdout)
}

/// The script's last line as JSON; `{"error": …}` is its refusal.
pub(super) fn read(stdout: &str) -> Result<Value, LoopError> {
    let v = stdout.lines().rev().find_map(|l| serde_json::from_str::<Value>(l.trim()).ok().filter(Value::is_object));
    let v = v.ok_or_else(|| LoopError::Said("the loop's script printed nothing: update the clone and run pnpm install in it".to_owned()))?;
    match v["error"].as_str() {
        Some(e) => Err(LoopError::Said(e.to_owned())),
        None => Ok(v),
    }
}
