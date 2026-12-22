use std::{
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};

use serde_json::Value;
use tokio::process::Command;

use super::{config::SCRIPT, types::ProductionError};
use crate::pack::{self, health, station::valid_film_id};

/// The arguments of `list`, after the script path.
///
/// # Errors
/// On a repo that is not a plain name.
pub fn list_args(repo: &str) -> Result<Vec<String>, ProductionError> {
    let mut a = vec!["list".to_owned(), "--json".to_owned()];
    if !repo.is_empty() {
        if !pack::valid_name(repo) {
            return Err(ProductionError::Bad("repo name is invalid".to_owned()));
        }
        a.extend(["--repo".to_owned(), repo.to_owned()]);
    }
    Ok(a)
}

/// The arguments of `status`, after the script path.
///
/// # Errors
/// On an id that is not a film id.
pub fn status_args(id: &str) -> Result<Vec<String>, ProductionError> {
    if !valid_film_id(id) {
        return Err(ProductionError::Bad("film id is invalid".to_owned()));
    }
    Ok(vec!["status".to_owned(), id.to_owned(), "--json".to_owned()])
}

/// The JSON value in a script's stdout; it may follow log noise, so the first `{` or `[` is tried too.
#[must_use]
pub fn json_of(stdout: &str) -> Option<Value> {
    serde_json::from_str::<Value>(stdout.trim()).ok().or_else(|| {
        let start = stdout.find(['{', '['])?;
        serde_json::from_str::<Value>(stdout[start..].trim()).ok()
    })
}

/// The produce script: the user's skills folder first, else kun's checkout.
pub(super) fn script_path(home: &Path, kun: &Path) -> Option<PathBuf> {
    [home.join(".claude/skills"), kun.join(".claude/skills")]
        .into_iter()
        .map(|d| d.join(SCRIPT))
        .find(|p| p.is_file())
}

/// The produce script with kun's checkout first: a freshly updated kun can be ahead of the installed copy.
pub(super) fn script_path_kun_first(home: &Path, kun: &Path) -> Option<PathBuf> {
    [kun.join(".claude/skills"), home.join(".claude/skills")]
        .into_iter()
        .map(|d| d.join(SCRIPT))
        .find(|p| p.is_file())
}

pub(super) async fn run_produce(extra: Vec<String>, timeout: Duration) -> Result<String, ProductionError> {
    run_produce_with(extra, timeout, false).await
}

pub(super) async fn run_produce_with(extra: Vec<String>, timeout: Duration, kun_first: bool) -> Result<String, ProductionError> {
    let kun = pack::kun_dir().map_err(|e| ProductionError::Run(e.to_string()))?;
    let home = dirs::home_dir().ok_or_else(|| ProductionError::Run("could not find the home folder".to_owned()))?;
    let found = if kun_first { script_path_kun_first(&home, &kun) } else { script_path(&home, &kun) };
    let script = found.ok_or_else(|| ProductionError::Run("the produce skill is not installed".to_owned()))?;
    let mut argv = vec!["node".to_owned(), script.display().to_string()];
    argv.extend(extra);
    let checked = health::safe_argv(&argv, &home, &kun).map_err(ProductionError::Run)?;
    run_checked(&checked, &home, timeout, "produce").await
}

/// One of kun's own scripts (`<kun>/.claude/scripts/<name>`) with its arguments: the script must resolve under that folder.
///
/// # Errors
/// When kun or node is not on this computer, the script is missing, it times out, or it prints nothing.
pub async fn run_kun_script(name: &str, extra: Vec<String>, timeout: Duration) -> Result<String, ProductionError> {
    let kun = pack::kun_dir().map_err(|e| ProductionError::Run(e.to_string()))?;
    let home = dirs::home_dir().ok_or_else(|| ProductionError::Run("could not find the home folder".to_owned()))?;
    let mut argv = vec!["node".to_owned(), kun.join(".claude/scripts").join(name).display().to_string()];
    argv.extend(extra);
    let checked = health::safe_argv_under(&argv, &home, &[kun.join(".claude/scripts")]).map_err(ProductionError::Run)?;
    run_checked(&checked, &home, timeout, name).await
}

/// Runs a validated `node <script> …` argv with no shell: stdout on success, the last stderr line when it printed nothing.
async fn run_checked(checked: &[String], home: &Path, timeout: Duration, label: &str) -> Result<String, ProductionError> {
    let _busy = crate::health::brief(); // a silent update waits for the script
    let dirs = crate::driver::search_dirs();
    let node = crate::driver::find_node(&dirs)
        .ok_or_else(|| ProductionError::Run("node was not found on this computer".to_owned()))?;
    let mut cmd = crate::quiet::hidden(Command::new(node));
    cmd.args(&checked[1..])
        .current_dir(home)
        .env("PATH", crate::driver::run_path(&dirs))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let out = tokio::time::timeout(timeout, cmd.output())
        .await
        .map_err(|_| ProductionError::Run(format!("{label} timed out after {} s", timeout.as_secs())))?
        .map_err(|e| ProductionError::Run(format!("could not run {label}: {e}")))?;
    let stdout = String::from_utf8_lossy(&out.stdout).into_owned();
    if stdout.trim().is_empty() {
        let err = String::from_utf8_lossy(&out.stderr);
        let line = err.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("no output");
        return Err(ProductionError::Run(format!("{label} failed: {}", line.trim())));
    }
    Ok(stdout)
}
