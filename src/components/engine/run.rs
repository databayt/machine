use std::{path::{Path, PathBuf}, process::Stdio, time::Duration};

use tokio::process::Command;

use super::{config::MAX_OUTPUT, parse::{clip_tail, strip_ansi}, types::EngineError};

pub(super) fn find_tool(name: &'static str) -> Result<PathBuf, EngineError> {
    // GUI apps start with a minimal PATH, so look in the usual installer dirs first.
    // (Unix: system first, then Homebrew. Windows has none of these folders: Git's unix tools only.)
    let mut dirs_: Vec<PathBuf> = if cfg!(windows) {
        crate::terminal::git_dirs()
    } else {
        ["/usr/bin", "/bin", "/opt/homebrew/bin", "/usr/local/bin"]
            .iter()
            .map(PathBuf::from)
            .collect()
    };
    if let Some(path) = std::env::var_os("PATH") {
        dirs_.extend(std::env::split_paths(&path));
    }
    let exe = if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    };
    dirs_
        .into_iter()
        .map(|d| d.join(&exe))
        .find(|p| p.is_file())
        .ok_or(EngineError::NotInstalled(name))
}

pub(super) struct Captured {
    pub(super) ok: bool,
    pub(super) text: String,
}

pub(super) async fn run_capture(
    label: &'static str,
    mut cmd: Command,
    limit: Duration,
) -> Result<Captured, EngineError> {
    cmd.stdin(Stdio::null())
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("NO_COLOR", "1")
        .kill_on_drop(true);
    let out = tokio::time::timeout(limit, cmd.output())
        .await
        .map_err(|_| EngineError::Timeout(label, limit.as_secs()))?
        .map_err(|e| EngineError::Spawn(label, e))?;
    let mut text = String::from_utf8_lossy(&out.stdout).into_owned();
    let err = String::from_utf8_lossy(&out.stderr);
    if !err.trim().is_empty() {
        if !text.is_empty() && !text.ends_with('\n') {
            text.push('\n');
        }
        text.push_str(&err);
    }
    Ok(Captured {
        ok: out.status.success(),
        text: clip_tail(strip_ansi(&text).trim_end(), MAX_OUTPUT),
    })
}

pub(super) async fn git(dir: &Path, args: &[&str], limit: Duration) -> Result<Captured, EngineError> {
    let mut cmd = crate::quiet::hidden(Command::new(find_tool("git")?));
    cmd.arg("-C").arg(dir).args(args);
    run_capture("git", cmd, limit).await
}

pub(super) fn check_checkout(dir: &Path) -> Result<(), EngineError> {
    if dir.join(".git").exists() {
        Ok(())
    } else {
        Err(EngineError::NoCheckout(dir.display().to_string()))
    }
}
