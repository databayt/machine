//! github — the two GitHub moves of the "Your turn" card: the web sign-in, whose one-time code the in-app
//! `github-device` page types for the person, and accepting the databayt invitation with that sign-in.

use std::{
    process::Stdio,
    sync::{Mutex, PoisonError},
    time::Duration,
};

use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Command,
};

use super::model::ReadinessError;

/// The task page that takes the code.
pub(super) const TASK: &str = "github-device";
/// How long `gh` gets to print its code.
const CODE_WAIT: Duration = Duration::from_secs(30);
/// How long the person gets to approve it (GitHub's own codes last this long).
const SIGNIN_WAIT: Duration = Duration::from_mins(15);
const API_WAIT: Duration = Duration::from_secs(20);

/// The code of the sign-in that is waiting for the person.
static PENDING: Mutex<Option<String>> = Mutex::new(None);
/// One start at a time, so two taps never make two codes.
static STARTING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

fn pending() -> std::sync::MutexGuard<'static, Option<String>> {
    PENDING.lock().unwrap_or_else(PoisonError::into_inner)
}

pub(super) fn device_code() -> Option<String> {
    pending().clone()
}

/// The `XXXX-XXXX` on gh's "one-time code" line; no other 4-4 token counts.
#[must_use]
pub(super) fn code_in(line: &str) -> Option<String> {
    if !line.to_ascii_lowercase().contains("one-time code") {
        return None;
    }
    line.split_whitespace()
        .find(|w| w.len() == 9 && w.char_indices().all(|(i, c)| if i == 4 { c == '-' } else { c.is_ascii_uppercase() || c.is_ascii_digit() }))
        .map(str::to_owned)
}

fn gh() -> Result<Command, ReadinessError> {
    let dirs = crate::driver::search_dirs();
    let bin = crate::driver::find_binary("gh", &dirs).ok_or_else(|| ReadinessError::Other("gh is not installed yet".to_owned()))?;
    let mut cmd = crate::quiet::hidden(Command::new(bin));
    // The page is the app's own, so gh must not open a browser.
    cmd.env("PATH", crate::driver::run_path(&dirs))
        .env("BROWSER", "true")
        .env("GH_BROWSER", "true")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .env("NO_COLOR", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .kill_on_drop(true);
    Ok(cmd)
}

/// Starts the sign-in and returns its code; `gh` goes on waiting in the background. While one is
/// waiting, its code is returned again.
pub(super) async fn start() -> Result<String, ReadinessError> {
    let _one = STARTING.lock().await;
    if let Some(code) = device_code() {
        return Ok(code);
    }
    let mut child = gh()?
        .args(["auth", "login", "-h", "github.com", "-p", "https", "-w", "-s", "read:org,user,admin:public_key"])
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| ReadinessError::Other(format!("gh could not start: {e}")))?;
    let stderr = child.stderr.take().ok_or_else(|| ReadinessError::Other("gh gave no output".to_owned()))?;
    let mut lines = BufReader::new(stderr).lines();
    let code = tokio::time::timeout(CODE_WAIT, async {
        while let Ok(Some(line)) = lines.next_line().await {
            if let Some(code) = code_in(&line) {
                return Some(code);
            }
        }
        None
    })
    .await
    .ok()
    .flatten()
    .ok_or_else(|| ReadinessError::Other("GitHub gave no code; check the connection and try again".to_owned()))?;
    *pending() = Some(code.clone());
    tokio::spawn(async move {
        let done = tokio::time::timeout(SIGNIN_WAIT, async {
            // Drained to the end so gh never blocks on a full pipe.
            while let Ok(Some(_)) = lines.next_line().await {}
            child.wait().await
        })
        .await;
        *pending() = None;
        // What the installer does after a sign-in: git uses it for https.
        if matches!(done, Ok(Ok(s)) if s.success())
            && let Ok(mut cmd) = gh()
        {
            let _ = cmd.args(["auth", "setup-git"]).status().await;
        }
    });
    Ok(code)
}

/// Accepts the pending databayt invitation.
pub(super) async fn accept_invite() -> Result<(), ReadinessError> {
    let mut cmd = gh()?;
    cmd.args(["api", "-X", "PATCH", "/user/memberships/orgs/databayt", "-f", "state=active"]).stderr(Stdio::piped());
    let out = tokio::time::timeout(API_WAIT, cmd.output())
        .await
        .map_err(|_| ReadinessError::Other("GitHub took too long".to_owned()))?
        .map_err(|e| ReadinessError::Other(format!("gh could not start: {e}")))?;
    if out.status.success() {
        return Ok(());
    }
    // gh's own first line says why: no invitation, or a sign-in that may not accept one.
    let why = String::from_utf8_lossy(&out.stderr);
    Err(ReadinessError::Other(why.lines().next().unwrap_or("GitHub refused").trim().to_owned()))
}

#[cfg(test)]
#[path = "github_test.rs"]
mod tests;
