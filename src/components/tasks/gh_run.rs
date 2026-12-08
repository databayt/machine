use std::{process::Stdio, time::Duration};

use tokio::{io::AsyncWriteExt, process::Command};

use super::{gh_args::valid_repo, gh_parse::reason_of, gh_types::IssueError};

/// How long one `gh` call may take.
const TIMEOUT: Duration = Duration::from_secs(20);

/// The most a comment may carry (GitHub's own limit is 65 536).
pub(super) const MAX_BODY: usize = 60_000;

fn gh_command() -> Option<Command> {
    let dirs = crate::driver::search_dirs();
    let bin = crate::driver::find_binary("gh", &dirs)?;
    let mut cmd = crate::quiet::hidden(Command::new(bin));
    cmd.env("PATH", crate::driver::run_path(&dirs))
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .env("NO_COLOR", "1")
        .kill_on_drop(true)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    Some(cmd)
}

/// Runs `gh` with `args`, `stdin` piped in when given. Returns stdout, or the reason it failed.
pub(super) async fn run(args: &[String], stdin: Option<&str>) -> Result<String, String> {
    let mut cmd = gh_command().ok_or_else(|| "gh is not installed".to_owned())?;
    cmd.args(args).stdin(if stdin.is_some() {
        Stdio::piped()
    } else {
        Stdio::null()
    });
    let work = async {
        let mut child = cmd
            .spawn()
            .map_err(|e| format!("gh could not start: {e}"))?;
        if let (Some(body), Some(mut pipe)) = (stdin, child.stdin.take()) {
            pipe.write_all(body.as_bytes())
                .await
                .map_err(|e| e.to_string())?;
            pipe.shutdown().await.map_err(|e| e.to_string())?;
        }
        child.wait_with_output().await.map_err(|e| e.to_string())
    };
    let out = tokio::time::timeout(TIMEOUT, work)
        .await
        .map_err(|_| "gh took too long".to_owned())??;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        Err(reason_of(&String::from_utf8_lossy(&out.stderr)))
    }
}

pub(super) fn check(repo: &str, number: u32) -> Result<(), IssueError> {
    if !valid_repo(repo) {
        return Err(IssueError::Invalid("repository name is invalid"));
    }
    if number == 0 {
        return Err(IssueError::Invalid("issue number is invalid"));
    }
    Ok(())
}
