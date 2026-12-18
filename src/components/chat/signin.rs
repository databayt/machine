//! Signing in to Claude Code from the chat: `claude auth login` run by the app. The person's browser opens by itself; the
//! card shows the same link, and takes the code some browsers hand out instead. Claude Code keeps the sign-in: Kun never
//! sees a token, and neither the code nor the link is logged.

use std::{
    process::Stdio,
    sync::{Mutex, PoisonError},
    time::Duration,
};

use serde::Serialize;
use tauri::ipc::Channel;
use tokio::{
    io::{AsyncBufReadExt as _, AsyncWriteExt as _, BufReader},
    process::Command,
    sync::mpsc,
};
use ts_rs::TS;

use crate::driver::{self, DriverKind};

use super::{ready, types::ChatError};

/// How long the person has to finish in the browser.
const LIMIT: Duration = Duration::from_mins(10);
const CODE_MAX: usize = 4096;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "lowercase")]
#[ts(export, export_to = "chat/signin.ts")]
pub(super) enum SignIn {
    /// The page to sign in on, in case the browser did not open.
    Link { url: String },
    /// Claude Code did not take the code.
    BadCode,
    Done,
    Failed,
}

/// The sign-in that is running: one at a time, and a new one ends the old.
static RUNNING: Mutex<Option<mpsc::Sender<String>>> = Mutex::new(None);

fn running() -> std::sync::MutexGuard<'static, Option<mpsc::Sender<String>>> {
    RUNNING.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The sign-in page in one line of output, and only on Anthropic's own hosts. The line may hold terminal link codes. Pure.
pub(super) fn link_in(line: &str) -> Option<String> {
    let at = line.rfind("https://")?;
    let url: String = line[at..].chars().take_while(|c| !c.is_whitespace() && !c.is_control()).collect();
    let host = url.strip_prefix("https://")?.split(['/', '?', '#']).next()?;
    ["claude.ai", "claude.com", "platform.claude.com", "console.anthropic.com"].contains(&host).then_some(url)
}

/// A pasted code as one line, or none when it cannot be one. Pure.
pub(super) fn clean_code(raw: &str) -> Option<String> {
    let code = raw.trim();
    (!code.is_empty() && code.len() <= CODE_MAX && code.chars().all(|c| c.is_ascii_graphic())).then(|| code.to_owned())
}

/// `claude_signin` — signs in and reports on `channel`: the link, then how it ended. Resolves when it is over.
#[tauri::command]
pub(super) async fn claude_signin(channel: Channel<SignIn>) -> Result<(), ChatError> {
    let dirs = driver::search_dirs();
    let found = driver::find_driver(DriverKind::Claude, &dirs).ok_or(driver::DriverError::NotInstalled("claude"))?;
    let (tx, mut rx) = mpsc::channel::<String>(4);
    // Weak: this copy must not keep the channel open, or a cancel would never be heard.
    let mine = tx.downgrade();
    *running() = Some(tx);
    let ok = login(&found, &dirs, &mut rx, &channel).await.unwrap_or(false);
    {
        let mut now = running();
        if mine.upgrade().is_some_and(|m| now.as_ref().is_some_and(|t| t.same_channel(&m))) {
            *now = None;
        }
    }
    if ok {
        ready::note_signed_in("agent:claude", true);
    }
    let _ = channel.send(if ok { SignIn::Done } else { SignIn::Failed });
    Ok(())
}

/// One line of `claude auth login`, as the card hears it.
fn tell(line: &str, channel: &Channel<SignIn>) {
    if let Some(url) = link_in(line) {
        let _ = channel.send(SignIn::Link { url });
    } else if line.contains("doesn't look like") || line.contains("Invalid code") {
        let _ = channel.send(SignIn::BadCode);
    }
}

async fn login(found: &std::path::Path, dirs: &[std::path::PathBuf], codes: &mut mpsc::Receiver<String>, channel: &Channel<SignIn>) -> Option<bool> {
    let (program, lead) = driver::command_for(found);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    for key in driver::own_session_markers() {
        cmd.env_remove(key);
    }
    let mut child = cmd
        .env("PATH", driver::run_path(dirs))
        .args(&lead)
        .args(["auth", "login", "--claudeai"])
        .current_dir(std::env::temp_dir())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .ok()?;
    let mut stdin = child.stdin.take()?;
    let mut lines = BufReader::new(child.stdout.take()?).lines();
    let clock = tokio::time::sleep(LIMIT);
    tokio::pin!(clock);
    let mut reading = true;
    loop {
        tokio::select! {
            line = lines.next_line(), if reading => match line {
                Ok(Some(line)) => tell(&line, channel),
                _ => reading = false,
            },
            code = codes.recv() => match code {
                Some(code) => {
                    stdin.write_all(format!("{code}\n").as_bytes()).await.ok()?;
                    stdin.flush().await.ok()?;
                }
                // Cancelled, or another sign-in took over: dropping the child ends it.
                None => return Some(false),
            },
            status = child.wait() => {
                // What it wrote last may still be in the pipe. The wait is short: the browser it opened can hold the pipe open.
                while let Ok(Ok(Some(line))) = tokio::time::timeout(Duration::from_millis(300), lines.next_line()).await {
                    tell(&line, channel);
                }
                return Some(status.ok()?.success());
            }
            () = &mut clock => return Some(false),
        }
    }
}

/// `claude_signin_code` — the code the browser showed. False when it cannot be a code or no sign-in is running.
#[tauri::command]
pub(super) async fn claude_signin_code(code: String) -> bool {
    let (Some(code), Some(tx)) = (clean_code(&code), running().clone()) else { return false };
    tx.send(code).await.is_ok()
}

/// `claude_signin_cancel` — ends the sign-in that is running.
#[tauri::command]
pub(super) fn claude_signin_cancel() {
    *running() = None;
}

#[cfg(test)]
#[path = "signin_test.rs"]
mod tests;
