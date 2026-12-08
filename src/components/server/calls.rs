use std::{
    path::{Path, PathBuf},
    time::Duration,
};

use super::{
    config::RUNNER_SCRIPT,
    types::{Call, Program, RunOut, ServerError},
    validation::{kun_path_is_safe, runner_source_has_verbs},
};

/// The program and the leading arguments that run kun's server-mode script for this OS; the verb goes after.
/// Unknown OS = None. The path is built as text so the answer does not depend on the host that asks.
#[must_use]
pub fn script_for(os: &str, kun: &Path) -> Option<(Program, Vec<String>)> {
    let root = kun.to_str()?.trim_end_matches(['/', '\\']);
    match os {
        "macos" => Some((Program::Bash, vec![format!("{root}/.claude/scripts/keepawake-admin.sh")])),
        "linux" => Some((Program::Bash, vec![format!("{root}/.claude/scripts/server-mode-linux.sh")])),
        "windows" => Some((
            Program::PowerShell,
            ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File"]
                .into_iter()
                .map(str::to_owned)
                .chain([format!("{root}\\.claude\\scripts\\server-mode.ps1")])
                .collect(),
        )),
        _ => None,
    }
}

/// The server-mode script's call for one verb. Refuses before anything runs when the path is unsafe or the script is missing.
pub(super) fn script_call(os: &str, kun: &Path, verb: &[String], timeout: Duration) -> Result<Call, ServerError> {
    let text = kun.to_str().ok_or(ServerError::UnsafePath)?;
    if !kun_path_is_safe(os, text) {
        return Err(ServerError::UnsafePath);
    }
    let (program, mut args) = script_for(os, kun).ok_or(ServerError::NoScript)?;
    let script = args.last().map(PathBuf::from).ok_or(ServerError::NoScript)?;
    if !script.is_file() {
        return Err(ServerError::NoScript);
    }
    args.extend(verb.iter().cloned());
    Ok(Call { program, args, timeout })
}

pub(super) fn strings(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|p| (*p).to_owned()).collect()
}

/// `apply --minutes N` plus `--message` only when the note is wanted. N is a validated number: the only text the page influences.
#[must_use]
pub fn apply_verb(minutes: u32, message: bool) -> Vec<String> {
    let mut verb = strings(&["apply", "--minutes"]);
    verb.push(minutes.to_string());
    if message {
        verb.push("--message".to_owned());
    }
    verb
}

/// The last non-empty line of a failed run, trimmed to something a person can read.
#[must_use]
pub fn last_line(out: &RunOut) -> String {
    let pick = |text: &str| text.lines().rev().map(str::trim).find(|l| !l.is_empty()).map(str::to_owned);
    pick(&out.stderr)
        .or_else(|| pick(&out.stdout))
        .unwrap_or_else(|| "it failed without a message".to_owned())
        .chars()
        .take(200)
        .collect()
}

pub(super) fn runner_call(kun: &Path, verb: &[&str], timeout: Duration) -> Result<Call, ServerError> {
    let text = kun.to_str().ok_or(ServerError::UnsafePath)?;
    if !kun_path_is_safe(std::env::consts::OS, text) {
        return Err(ServerError::UnsafePath);
    }
    let script = kun.join(RUNNER_SCRIPT);
    let source = std::fs::read_to_string(&script).map_err(|_| ServerError::NoRunnerVerbs)?;
    if !runner_source_has_verbs(&source) {
        return Err(ServerError::NoRunnerVerbs);
    }
    let mut args = vec![script.display().to_string()];
    args.extend(strings(verb));
    Ok(Call { program: Program::Node, args, timeout })
}
