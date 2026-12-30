//! `cli_signin` — signs a terminal agent in from the app's own page. The agent's CLI does the sign-in and keeps the
//! token; Kun starts it, opens the address it prints, types the code it prints, and hands back the code the page shows.
//!
//! One sign-in per task page, a new one ends the old, and closing the page ends the CLI. The address must be on the
//! agent's own hosts. Neither a code nor an address is logged, and a code never reaches the interface.

use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{Mutex, PoisonError},
    time::Duration,
};

use tokio::{
    io::{AsyncBufReadExt as _, AsyncRead, AsyncWriteExt as _, BufReader},
    process::Command,
    sync::{mpsc, watch},
};

use super::model::ReadinessError;
use crate::driver::{self, DriverKind};

/// How long a CLI gets to print its address.
const LINK_WAIT: Duration = Duration::from_secs(30);
/// How long the person gets to finish (the codes last this long).
const PERSON_WAIT: Duration = Duration::from_mins(15);
/// How long the CLI gets to notice that the page is done.
const FINISH_WAIT: Duration = Duration::from_secs(25);
const CODE_MAX: usize = 4096;

/// How one agent signs in.
#[derive(Debug)]
pub(super) struct Cli {
    task: &'static str,
    kind: DriverKind,
    args: &'static [&'static str],
    hosts: &'static [&'static str],
    /// It prints a one-time code for the page.
    prints_code: bool,
}

const CLIS: [Cli; 3] = [
    Cli {
        task: "claude-login",
        kind: DriverKind::Claude,
        args: &["auth", "login", "--claudeai"],
        hosts: &["claude.ai", "claude.com", "platform.claude.com", "console.anthropic.com"],
        prints_code: false,
    },
    Cli { task: "codex-device", kind: DriverKind::Codex, args: &["login", "--device-auth"], hosts: &["auth.openai.com"], prints_code: true },
    // Its address already carries the code.
    Cli {
        task: "hermes-login",
        kind: DriverKind::Hermes,
        args: &["auth", "add", "nous", "--type", "oauth", "--no-browser"],
        hosts: &["portal.nousresearch.com"],
        prints_code: false,
    },
];

/// The agent `task`'s page signs in, when it is one.
pub(super) fn cli(task: &str) -> Option<&'static Cli> {
    CLIS.iter().find(|c| c.task == task)
}

struct Live {
    code: Option<String>,
    /// Dropping it ends the CLI.
    answer: mpsc::Sender<String>,
    ended: watch::Receiver<Option<bool>>,
}

static LIVE: Mutex<BTreeMap<&'static str, Live>> = Mutex::new(BTreeMap::new());

fn live() -> std::sync::MutexGuard<'static, BTreeMap<&'static str, Live>> {
    LIVE.lock().unwrap_or_else(PoisonError::into_inner)
}

/// A line without its terminal colours and link codes. Pure.
fn plain(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut chars = line.chars().peekable();
    while let Some(c) = chars.next() {
        if c != '\u{1b}' {
            if !c.is_control() {
                out.push(c);
            }
            continue;
        }
        match chars.next() {
            // Colours: up to the letter that ends them.
            Some('[') => while chars.next().is_some_and(|c| !('@'..='~').contains(&c)) {},
            // A link: up to BEL or ESC \.
            Some(']') => {
                while let Some(c) = chars.next() {
                    if c == '\u{7}' || (c == '\u{1b}' && chars.next_if_eq(&'\\').is_some()) {
                        break;
                    }
                }
            }
            _ => {}
        }
    }
    out
}

/// The address in a plain line, only on `hosts`. Pure.
fn link_in(line: &str, hosts: &[&str]) -> Option<String> {
    let at = line.find("https://")?;
    let url = line[at..].split_whitespace().next()?;
    let host = url.strip_prefix("https://")?.split(['/', '?', '#']).next()?;
    hosts.contains(&host).then(|| url.to_owned())
}

/// A line that is nothing but a device code (`XXXX-XXXX` or `XXXX-XXXXX`). Pure.
fn code_in(line: &str) -> Option<String> {
    let (a, b) = line.trim().split_once('-')?;
    let word = |s: &str| s.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit());
    (a.len() == 4 && matches!(b.len(), 4 | 5) && word(a) && word(b)).then(|| format!("{a}-{b}"))
}

/// The code a finished page shows for the CLI (`code:<value>`), as one plain line. Pure.
pub(super) fn shown_code(detail: &str) -> Option<String> {
    let code = detail.strip_prefix("code:")?.trim();
    (!code.is_empty() && code.len() <= CODE_MAX && code.chars().all(|c| c.is_ascii_graphic())).then(|| code.to_owned())
}

fn read_lines(from: impl AsyncRead + Unpin + Send + 'static, to: mpsc::Sender<String>) {
    tokio::spawn(async move {
        let mut lines = BufReader::new(from).lines();
        // Read to the end even when nobody listens, so the CLI never blocks on a full pipe.
        while let Ok(Some(line)) = lines.next_line().await {
            let _ = to.try_send(line);
        }
    });
}

/// Starts the sign-in behind `cli`'s page and returns the page's address.
///
/// # Errors
/// The agent is not installed, or it printed no address.
pub(super) async fn start(cli: &'static Cli) -> Result<String, ReadinessError> {
    let dirs = driver::search_dirs();
    let name = cli.kind.binary();
    let found = driver::find_driver(cli.kind, &dirs).ok_or_else(|| ReadinessError::Other(format!("{name} is not installed yet")))?;
    start_with(cli, &found, &dirs).await
}

async fn start_with(cli: &'static Cli, found: &Path, dirs: &[PathBuf]) -> Result<String, ReadinessError> {
    cancel(cli.task);
    let name = cli.kind.binary();
    let (program, lead) = driver::command_for(found);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    for key in driver::own_session_markers() {
        cmd.env_remove(key);
    }
    let mut child = cmd
        .env("PATH", driver::run_path(dirs))
        // The page is the app's own, so the CLI must not open a browser; Hermes is Python, which holds piped lines back.
        .env("BROWSER", "true")
        .env("NO_COLOR", "1")
        .env("PYTHONUNBUFFERED", "1")
        .args(&lead)
        .args(cli.args)
        .current_dir(std::env::temp_dir())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| ReadinessError::Other(format!("{name} could not start: {e}")))?;
    let (line_tx, mut lines) = mpsc::channel::<String>(64);
    if let Some(out) = child.stdout.take() {
        read_lines(out, line_tx.clone());
    }
    if let Some(err) = child.stderr.take() {
        read_lines(err, line_tx);
    }
    let (address, code) = tokio::time::timeout(LINK_WAIT, async {
        let (mut address, mut code) = (None, None);
        while let Some(line) = lines.recv().await {
            let line = plain(&line);
            address = address.or_else(|| link_in(&line, cli.hosts));
            code = code.or_else(|| cli.prints_code.then(|| code_in(&line)).flatten());
            if address.is_some() && (code.is_some() || !cli.prints_code) {
                break;
            }
        }
        address.map(|l| (l, code))
    })
    .await
    .ok()
    .flatten()
    .filter(|(_, code)| code.is_some() || !cli.prints_code)
    .ok_or_else(|| ReadinessError::Other(format!("{name} gave no sign-in page; check the connection and try again")))?;

    let (answer, mut from_page) = mpsc::channel::<String>(2);
    let (tell, ended) = watch::channel(None);
    live().insert(cli.task, Live { code, answer, ended });
    let target = crate::chat::ready::agent_target(cli.kind);
    tokio::spawn(async move {
        let mut stdin = child.stdin.take();
        let clock = tokio::time::sleep(PERSON_WAIT);
        tokio::pin!(clock);
        let ok = loop {
            tokio::select! {
                status = child.wait() => break status.is_ok_and(|s| s.success()),
                code = from_page.recv() => match (code, stdin.as_mut()) {
                    (Some(code), Some(pipe)) => {
                        let _ = pipe.write_all(format!("{code}\n").as_bytes()).await;
                        let _ = pipe.flush().await;
                    }
                    // The page was closed: dropping the child ends it.
                    _ => break false,
                },
                () = &mut clock => break false,
            }
        };
        if ok {
            crate::chat::ready::note_signed_in(&target, true);
        }
        let _ = tell.send(Some(ok));
    });
    Ok(address)
}

/// What the page is given: the one-time code its CLI printed, if any.
pub(super) fn input(task: &str) -> serde_json::Value {
    live().get(task).and_then(|l| l.code.clone()).map_or_else(|| serde_json::json!({}), |c| serde_json::json!({ "code": c }))
}

/// How `task`'s CLI ended; `None` while it runs or when there is none.
pub(super) fn ended(task: &str) -> Option<bool> {
    live().get(task).and_then(|l| *l.ended.borrow())
}

/// Hands over the code the finished page showed, when it showed one, and waits for the CLI's own word.
pub(super) async fn finish(task: &str, code: Option<String>) -> bool {
    finish_within(task, code, FINISH_WAIT).await
}

async fn finish_within(task: &str, code: Option<String>, limit: Duration) -> bool {
    let Some((answer, mut ended)) = live().get(task).map(|l| (l.answer.clone(), l.ended.clone())) else { return false };
    if let Some(code) = code {
        let _ = answer.send(code).await;
    }
    // `answer` lives until here, so the CLI is not taken for abandoned while it finishes.
    let done = tokio::time::timeout(limit, ended.wait_for(Option::is_some)).await;
    matches!(done, Ok(Ok(v)) if *v == Some(true))
}

/// Ends the sign-in behind `task`'s page.
pub(super) fn cancel(task: &str) {
    live().remove(task);
}

#[cfg(test)]
#[path = "cli_signin_test.rs"]
mod tests;
