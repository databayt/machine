use std::{path::{Path, PathBuf}, process::Stdio, time::Duration};

use tokio::process::Command;

use super::{
    config::{LOOP, RUN_TIMEOUT},
    parse::parse_json,
    types::{Done, SupportError},
    validation::job_args,
};
use crate::pack::{self, health};

pub(super) async fn exec(program: PathBuf, args: Vec<String>, timeout: Duration, home: &Path) -> Result<Done, SupportError> {
    let _busy = crate::health::brief(); // a silent update waits for the script
    let dirs = crate::driver::search_dirs();
    let (program, lead) = crate::driver::command_for_in(&program, &dirs);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    cmd.args(lead)
        .args(args)
        .current_dir(home)
        .env("PATH", crate::driver::run_path(&dirs))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let out = tokio::time::timeout(timeout, cmd.output())
        .await
        .map_err(|_| SupportError::Run(format!("timed out after {} s", timeout.as_secs())))?
        .map_err(|e| SupportError::Run(format!("could not run: {e}")))?;
    Ok(Done {
        ok: out.status.success(),
        stdout: String::from_utf8_lossy(&out.stdout).trim().to_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).trim().to_owned(),
    })
}

/// The last line of a failed run that says what went wrong (stderr first).
fn failure_line(d: &Done) -> String {
    d.stderr.lines().rev().chain(d.stdout.lines().rev()).find(|l| !l.trim().is_empty()).unwrap_or("no output").trim().to_owned()
}

async fn spawn(program: PathBuf, args: Vec<String>, timeout: Duration, home: &Path) -> Result<String, SupportError> {
    let d = exec(program, args, timeout, home).await?;
    if d.ok { Ok(d.stdout) } else { Err(SupportError::Run(failure_line(&d))) }
}

/// The last line of `text` that is a JSON object (the trial commands print one result line).
#[must_use]
pub fn last_json_line(text: &str) -> Option<String> {
    text.lines().rev().map(str::trim).find(|l| l.starts_with('{') && parse_json(l).is_some()).map(str::to_owned)
}

/// Runs a trial command: its one JSON result line comes back even when the exit code is not zero (`{ok:false}` is an answer,
/// not a crash); with no such line a failure is the usual error.
async fn spawn_result(program: PathBuf, args: Vec<String>, timeout: Duration, home: &Path) -> Result<String, SupportError> {
    let d = exec(program, args, timeout, home).await?;
    if let Some(line) = last_json_line(&d.stdout) {
        return Ok(line);
    }
    if d.ok { Ok(d.stdout) } else { Err(SupportError::Run(failure_line(&d))) }
}

pub(super) fn node() -> Result<PathBuf, SupportError> {
    crate::driver::find_node(&crate::driver::search_dirs())
        .ok_or_else(|| SupportError::Run("node was not found on this computer".to_owned()))
}

/// The checked absolute path of `<kun>/scripts/support/<script>` (only that folder is allowed).
pub(super) fn script(kun: &Path, home: &Path, name: &str) -> Result<String, SupportError> {
    let argv = vec!["node".to_owned(), kun.join("scripts/support").join(name).display().to_string()];
    let checked = health::safe_argv_under(&argv, home, &[kun.join("scripts/support")])
        .map_err(|_| SupportError::Run("the support tools are not installed (kun/scripts/support)".to_owned()))?;
    Ok(checked[1].clone())
}

pub(super) fn env_dirs() -> Result<(PathBuf, PathBuf), SupportError> {
    let kun = pack::kun_dir().map_err(|e| SupportError::Run(e.to_string()))?;
    let home = dirs::home_dir().ok_or_else(|| SupportError::Run("could not find the home folder".to_owned()))?;
    Ok((kun, home))
}

pub(super) async fn run_node(name: &str, args: Vec<String>, timeout: Duration) -> Result<String, SupportError> {
    let (kun, home) = env_dirs()?;
    let file = script(&kun, &home, name)?;
    let mut full = vec![file];
    full.extend(args);
    spawn(node()?, full, timeout, &home).await
}

/// Like [`run_node`], for the trial commands that answer with one JSON line.
pub(super) async fn run_node_result(name: &str, args: Vec<String>, timeout: Duration) -> Result<String, SupportError> {
    let (kun, home) = env_dirs()?;
    let file = script(&kun, &home, name)?;
    let mut full = vec![file];
    full.extend(args);
    spawn_result(node()?, full, timeout, &home).await
}

/// The job through `job-run.sh`, so the run ledger records it (what "Run now" and the timer both run).
pub(super) async fn run_ledger(job: &str) -> Result<String, SupportError> {
    ledger(job, None).await
}

/// The ingest timer's round: recorded as `support:ingest`, but it runs `loop.mjs tick` (ingest, then the brain, the auto answer and the follow-ups).
pub(super) async fn run_tick() -> Result<String, SupportError> {
    ledger("ingest", Some("tick")).await
}

async fn ledger(job: &str, sub: Option<&str>) -> Result<String, SupportError> {
    let (name, default_sub) = job_args(job)?;
    let sub = sub.map_or(default_sub, |s| vec![s.to_owned()]);
    let (kun, home) = env_dirs()?;
    let wrapper = home.join(".claude/bin/job-run.sh");
    if !wrapper.is_file() {
        return Err(SupportError::Run("job-run.sh is not installed (~/.claude/bin)".to_owned()));
    }
    let loop_path = script(&kun, &home, LOOP)?;
    let bash = crate::driver::search_dirs()
        .iter()
        .map(|d| d.join("bash"))
        .chain(std::iter::once(PathBuf::from("/bin/bash")))
        .find(|p| p.is_file())
        .ok_or_else(|| SupportError::Run("bash was not found on this computer".to_owned()))?;
    let mut args = vec![wrapper.display().to_string(), name, "--".to_owned(), "node".to_owned(), loop_path];
    args.extend(sub);
    spawn(bash, args, RUN_TIMEOUT, &home).await
}

pub(super) fn home() -> Result<PathBuf, SupportError> {
    dirs::home_dir().ok_or_else(|| SupportError::Run("could not find the home folder".to_owned()))
}
