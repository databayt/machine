//! install — the app installs a fresh computer, and the sign-in pages run inside it.
//!
//! The one-liner only opens this app; everything else happens here (the contract is
//! `kun/.claude/scripts/bootstrap/CONTRACT.md`, kun#254, machine#39):
//!
//! 1. **Fetch** the bootstrap scripts and the task adapters over https from `databayt/kun` into
//!    `<machine dir>/bootstrap/` (kun is not cloned yet, so nothing can be read from it).
//! 2. **Privileged**, once: the system password dialog (macOS `osascript … with administrator privileges`,
//!    Linux `pkexec`; Windows has none, the installer's UAC was it).
//! 3. **Bootstrap**, as the person, stdin `/dev/null`: `from-app-*.sh|ps1`. Every contract line it prints
//!    becomes a typed [`InstallEvent`] on `install:event`; [`InstallSnapshot`] is what a reload reads back.
//! 4. On `GH_CODE:<code>` a **task page** (the `github-device` adapter) opens as a hidden child webview
//!    (the same machinery as the Brainstorm seats, `web::open_task`). It is polled once a second; the app
//!    fills the code in, and only when a person must act (password, CAPTCHA, 2FA) is it laid over the
//!    Install screen with one plain line. [`Poll`] decides every move and is pure.
//! 5. On `DONE`, the readiness first run takes over (`readiness::after_install`).
//!
//! No shell is involved anywhere: programs get argument vectors, and the one string that crosses a
//! shell (the osascript command) is quoted by a pure function.

use std::{
    path::{Path, PathBuf},
    process::Stdio,
    sync::{
        Arc, LazyLock, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use serde::Serialize;
use serde_json::json;
use tauri::{
    AppHandle, Emitter, Runtime,
    plugin::{Builder, TauriPlugin},
};
use tokio::{
    io::{AsyncBufReadExt, BufReader},
    process::Command,
    sync::{Notify, mpsc},
};
use ts_rs::TS;

use crate::web::{self, Rect, TaskPage};

/// The scripts, relative to `.claude/scripts/` in the kun repository.
const SCRIPTS_BASE: &str = "https://raw.githubusercontent.com/databayt/kun/main/.claude/scripts/";
/// The task adapters (`scripts/web/tasks/`), a different root of the same repository.
const TASKS_BASE: &str = "https://raw.githubusercontent.com/databayt/kun/main/scripts/web/tasks/";
const TASK_FILES: [&str; 3] = ["index.json", "github-device.js", "claude-login.js"];
/// The task page the install itself opens.
const GITHUB_TASK: &str = "github-device";
const GITHUB_DEVICE_URL: &str = "https://github.com/login/device";

const MAX_FILE_BYTES: usize = 512 * 1024;
const FETCH_TIMEOUT: Duration = Duration::from_secs(30);
/// Each phase may take this long (a Command Line Tools download alone can take a quarter of an hour).
const PRIVILEGED_LIMIT: Duration = Duration::from_mins(25);
const BOOTSTRAP_LIMIT: Duration = Duration::from_mins(60);
const POLL_EVERY: Duration = Duration::from_secs(1);
const MAX_ADAPTER_BYTES: u64 = 256 * 1024;
const TAIL_LINES: usize = 6;

// ----------------------------------------------------------------------------- types

/// Where the run is.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "install/types.ts")]
pub enum Stage {
    #[default]
    Idle,
    Fetching,
    Privileged,
    Bootstrap,
    Done,
    Failed,
}

/// The databayt membership after the auto-accept.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "install/types.ts")]
pub enum OrgStatus {
    Active,
    Pending,
    #[serde(rename = "none")]
    Absent,
}

/// What a task page says (`window.__kunTask.state().state`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "kebab-case")]
#[ts(export, export_to = "install/types.ts")]
pub enum TaskKind {
    #[default]
    Loading,
    NeedsInput,
    YourTurn,
    Done,
    Error,
}

/// One thing that happened, in the order it happened.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[ts(export, export_to = "install/types.ts")]
pub enum InstallEvent {
    /// The app's own stage changed (fetching, the password step, the bootstrap).
    Stage { stage: Stage },
    /// `PROGRESS:<n>:<label>`: phase `n` started.
    Progress { phase: u32, label: String },
    /// `STEP_OK:<id>`.
    StepOk { id: String },
    /// `STEP_FAIL:<id>:<message>`.
    StepFail { id: String, message: String },
    /// `GH_CODE:<code>`: gh's device code is ready.
    GhCode { code: String },
    /// `GH_DONE:<login>`: gh is signed in.
    GhDone { login: String },
    /// `ORG:<status>`.
    Org { status: OrgStatus },
    /// `TOUCH:<label>`: a prompt the person saw.
    Touch { label: String },
    /// A task page's state; `yourTurn` and `error` carry the one line to show.
    Task { state: TaskKind, detail: String },
    /// `DONE`.
    Done,
    /// `FAILED:<message>`, or the app's own failure.
    Failed { message: String },
}

/// One checklist row.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct Item {
    pub id: String,
    pub ok: bool,
    pub message: Option<String>,
}

/// The task page that needs the person.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct TaskView {
    pub id: String,
    pub state: TaskKind,
    pub detail: String,
}

/// Everything the screen shows, rebuilt from the events; `install_state` hands it back after a reload.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct InstallSnapshot {
    pub running: bool,
    pub stage: Stage,
    pub phase: u32,
    pub label: String,
    pub items: Vec<Item>,
    pub touches: u32,
    pub code: Option<String>,
    pub login: Option<String>,
    pub org: Option<OrgStatus>,
    pub task: Option<TaskView>,
    pub failure: Option<String>,
}

impl InstallSnapshot {
    /// Folds one event in.
    pub fn apply(&mut self, event: &InstallEvent) {
        match event {
            InstallEvent::Stage { stage } => self.stage = *stage,
            InstallEvent::Progress { phase, label } => {
                self.phase = *phase;
                self.label.clone_from(label);
            }
            InstallEvent::StepOk { id } => self.put(id, true, None),
            InstallEvent::StepFail { id, message } => self.put(id, false, Some(message.clone())),
            InstallEvent::GhCode { code } => self.code = Some(code.clone()),
            InstallEvent::GhDone { login } => {
                self.login = Some(login.clone());
                self.code = None;
                self.task = None;
            }
            InstallEvent::Org { status } => self.org = Some(*status),
            InstallEvent::Touch { .. } => self.touches += 1,
            InstallEvent::Task { state, detail } => {
                self.task = matches!(state, TaskKind::YourTurn | TaskKind::Error).then(|| TaskView {
                    id: GITHUB_TASK.to_owned(),
                    state: *state,
                    detail: detail.clone(),
                });
            }
            InstallEvent::Done => {
                self.stage = Stage::Done;
                self.running = false;
                self.task = None;
                self.failure = None;
            }
            InstallEvent::Failed { message } => {
                self.stage = Stage::Failed;
                self.running = false;
                self.task = None;
                self.failure = Some(message.clone());
            }
        }
    }

    fn put(&mut self, id: &str, ok: bool, message: Option<String>) {
        let row = Item { id: id.to_owned(), ok, message };
        match self.items.iter_mut().find(|i| i.id == id) {
            Some(old) => *old = row,
            None => self.items.push(row),
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum InstallError {
    #[error("the install is already running")]
    Busy,
    #[error("{0}")]
    Web(String),
}

impl Serialize for InstallError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

// ----------------------------------------------------------------------------- the contract lines (pure)

fn clip(text: &str, max: usize) -> String {
    text.trim().chars().take(max).collect()
}

/// A step id: `brew`, `gh`, `claude.cli`, `repo.kun`.
#[must_use]
pub fn valid_step_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

/// gh's device code: `XXXX-XXXX`, letters and digits.
#[must_use]
pub fn valid_code(code: &str) -> bool {
    let mut parts = code.split('-');
    let (Some(a), Some(b), None) = (parts.next(), parts.next(), parts.next()) else { return false };
    [a, b].iter().all(|p| p.len() == 4 && p.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit()))
}

/// A GitHub login: letters, digits and single dashes, at most 39.
#[must_use]
pub fn valid_login(login: &str) -> bool {
    !login.is_empty() && login.len() <= 39 && login.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// One output line as an event, or `None` when it is log (§4 of the contract).
#[must_use]
pub fn parse_line(line: &str) -> Option<InstallEvent> {
    let line = line.trim();
    if line == "DONE" {
        return Some(InstallEvent::Done);
    }
    let (head, rest) = line.split_once(':')?;
    match head {
        "PROGRESS" => {
            let (n, label) = rest.split_once(':')?;
            Some(InstallEvent::Progress { phase: n.trim().parse().ok()?, label: clip(label, 200) })
        }
        "STEP_OK" => valid_step_id(rest.trim()).then(|| InstallEvent::StepOk { id: rest.trim().to_owned() }),
        "STEP_FAIL" => {
            let (id, message) = rest.split_once(':').unwrap_or((rest, ""));
            valid_step_id(id.trim()).then(|| InstallEvent::StepFail { id: id.trim().to_owned(), message: clip(message, 400) })
        }
        "GH_CODE" => valid_code(rest.trim()).then(|| InstallEvent::GhCode { code: rest.trim().to_owned() }),
        "GH_DONE" => valid_login(rest.trim()).then(|| InstallEvent::GhDone { login: rest.trim().to_owned() }),
        "ORG" => match rest.trim() {
            "active" => Some(InstallEvent::Org { status: OrgStatus::Active }),
            "pending" => Some(InstallEvent::Org { status: OrgStatus::Pending }),
            "none" => Some(InstallEvent::Org { status: OrgStatus::Absent }),
            _ => None,
        },
        "TOUCH" => Some(InstallEvent::Touch { label: clip(rest, 200) }),
        "FAILED" => Some(InstallEvent::Failed { message: clip(rest, 400) }),
        _ => None,
    }
}

// ----------------------------------------------------------------------------- what to fetch and run (pure)

/// The operating system the plan is for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Os {
    Mac,
    Linux,
    Windows,
}

impl Os {
    #[must_use]
    pub const fn current() -> Self {
        if cfg!(windows) {
            Self::Windows
        } else if cfg!(target_os = "macos") {
            Self::Mac
        } else {
            Self::Linux
        }
    }
}

/// The scripts to fetch, relative to `.claude/scripts/` (and to the bootstrap folder).
#[must_use]
pub const fn script_files(os: Os) -> &'static [&'static str] {
    match os {
        Os::Mac => &["bootstrap/from-app-mac.sh", "onboarding-mac.sh", "lib/zero-touch.sh", "lib/agents.sh"],
        Os::Linux => &["bootstrap/from-app-linux.sh", "onboarding-linux.sh", "lib/zero-touch.sh", "lib/agents.sh"],
        Os::Windows => &["bootstrap/from-app-windows.ps1"],
    }
}

/// One file to download.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fetch {
    pub url: String,
    pub dest: PathBuf,
    /// A missing optional file does not fail the install (the person types the code themselves).
    pub required: bool,
}

/// Every download, with where it lands under `root` (`<machine dir>/bootstrap`).
#[must_use]
pub fn fetch_plan(os: Os, root: &Path) -> Vec<Fetch> {
    let scripts = script_files(os).iter().map(|rel| Fetch { url: format!("{SCRIPTS_BASE}{rel}"), dest: root.join(rel), required: true });
    let tasks = TASK_FILES.iter().map(|name| Fetch { url: format!("{TASKS_BASE}{name}"), dest: root.join("web/tasks").join(name), required: false });
    scripts.chain(tasks).collect()
}

/// A login name that is safe to interpolate into the root command: lowercase, as the contract requires
/// (`^[a-z_][a-z0-9_.-]*$`), at most 32 characters.
#[must_use]
pub fn valid_user(user: &str) -> bool {
    let mut chars = user.chars();
    let Some(first) = chars.next() else { return false };
    user.len() <= 32 && (first.is_ascii_lowercase() || first == '_') && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '_' | '.' | '-'))
}

/// Where root fetches its own copy of the privileged script. Never the user-writable bootstrap folder: a
/// process that can write there must not be able to choose what root runs.
fn privileged_url(os: Os) -> Option<String> {
    match os {
        Os::Mac => Some(format!("{SCRIPTS_BASE}bootstrap/privileged-mac.sh")),
        Os::Linux => Some(format!("{SCRIPTS_BASE}bootstrap/privileged-linux.sh")),
        Os::Windows => None,
    }
}

/// Where the root run logs: a folder that must not exist yet (root creates it), under the temp dir.
#[must_use]
pub fn privileged_log_path(tmp: &Path, nonce: &str) -> PathBuf {
    tmp.join(format!("kun-priv-{nonce}")).join("out.log")
}

/// A hard-to-guess suffix for the root log folder. Guessing it only lets someone make the install fail
/// (`mkdir` refuses), never steer root; so time and pid are enough, no RNG crate needed.
fn nonce() -> String {
    let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    format!("{:x}{:x}", nanos, std::process::id())
}

/// The one command root runs: fetch the script over https into a root-owned temporary folder, run it for
/// `user` with its output in `log` (the app tails it), remove the folder, and exit with the script's status.
/// `None` when the user name is not valid or the log path holds a control character.
#[must_use]
pub fn privileged_shell(os: Os, user: &str, log: &Path) -> Option<String> {
    let url = privileged_url(os)?;
    let dir = log.parent()?.to_str()?;
    let log = log.to_str()?;
    if !valid_user(user) || log.chars().any(char::is_control) || dir.is_empty() {
        return None;
    }
    // Root creates the log's folder itself, fresh (`mkdir` refuses a path that exists, a planted symlink
    // included), readable by the person and writable only by root: the redirect can never be steered onto a
    // file of root's.
    Some(format!(
        "mkdir -m 755 {dir} || exit 97; t=$(mktemp -d /var/root/kun.XXXX 2>/dev/null || mktemp -d); curl -fsSL {url} -o \"$t/p.sh\" && /bin/bash \"$t/p.sh\" {user} > {log} 2>&1; rc=$?; rm -rf \"$t\"; exit $rc",
        dir = crate::readiness::shell_quote(dir),
        log = crate::readiness::shell_quote(log),
    ))
}

/// `osascript`'s arguments for `do shell script "<shell>" with administrator privileges`: the command is
/// escaped for the `AppleScript` string literal. `None` when it holds a control character.
#[must_use]
pub fn osascript_args(shell: &str) -> Option<Vec<String>> {
    if shell.chars().any(char::is_control) {
        return None;
    }
    let literal = shell.replace('\\', "\\\\").replace('"', "\\\"");
    Some(vec!["-e".to_owned(), format!("do shell script \"{literal}\" with administrator privileges")])
}

/// The privileged step's program and arguments; `None` where there is none (Windows) or the inputs are unsafe.
#[must_use]
pub fn privileged_command(os: Os, user: &str, log: &Path) -> Option<(String, Vec<String>)> {
    let shell = privileged_shell(os, user, log)?;
    match os {
        Os::Mac => osascript_args(&shell).map(|a| ("osascript".to_owned(), a)),
        Os::Linux => Some(("pkexec".to_owned(), vec!["/bin/sh".to_owned(), "-c".to_owned(), shell])),
        Os::Windows => None,
    }
}

/// Splits a growing log into whole lines: bytes of an unfinished last line wait for the rest.
#[derive(Debug, Default)]
pub struct LogTail {
    partial: String,
}

impl LogTail {
    pub fn feed(&mut self, chunk: &str) -> Vec<String> {
        self.partial.push_str(chunk);
        let mut out = Vec::new();
        while let Some(i) = self.partial.find('\n') {
            out.push(self.partial[..i].trim_end_matches('\r').to_owned());
            self.partial.drain(..=i);
        }
        out
    }

    /// The unfinished last line, at the end of the log.
    pub fn finish(&mut self) -> Option<String> {
        let rest = std::mem::take(&mut self.partial);
        (!rest.trim().is_empty()).then_some(rest)
    }
}

/// The user-level step's program and arguments.
#[must_use]
pub fn user_command(os: Os, root: &Path) -> Option<(String, Vec<String>)> {
    match os {
        Os::Mac => Some(("/bin/bash".to_owned(), vec![root.join("bootstrap/from-app-mac.sh").to_str()?.to_owned()])),
        Os::Linux => Some(("/bin/bash".to_owned(), vec![root.join("bootstrap/from-app-linux.sh").to_str()?.to_owned()])),
        Os::Windows => Some((
            "powershell.exe".to_owned(),
            ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"]
                .iter()
                .map(|s| (*s).to_owned())
                .chain([root.join("bootstrap/from-app-windows.ps1").to_str()?.to_owned()])
                .collect(),
        )),
    }
}

/// Why the password step failed, in a line: a cancelled dialog is not an error to dig into.
#[must_use]
pub fn privileged_failure(tail: &str) -> String {
    let lower = tail.to_lowercase();
    if lower.contains("-128") || lower.contains("user canceled") || lower.contains("user cancelled") || lower.contains("dismissed") {
        "The password step was cancelled.".to_owned()
    } else if tail.trim().is_empty() {
        "The password step did not finish.".to_owned()
    } else {
        format!("The password step failed: {}", clip(tail, 300))
    }
}

// ----------------------------------------------------------------------------- the task page loop (pure decisions)

/// What a poll of the task page said.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TaskState {
    pub kind: TaskKind,
    pub detail: String,
}

/// `{state, detail}` from the page's JSON; an unknown state counts as still loading.
#[must_use]
pub fn task_state_from(v: &serde_json::Value) -> TaskState {
    let kind = match v.get("state").and_then(|s| s.as_str()) {
        Some("needs-input") => TaskKind::NeedsInput,
        Some("your-turn") => TaskKind::YourTurn,
        Some("done") => TaskKind::Done,
        Some("error") => TaskKind::Error,
        _ => TaskKind::Loading,
    };
    TaskState { kind, detail: clip(v.get("detail").and_then(|d| d.as_str()).unwrap_or(""), 300) }
}

/// What the loop does after a poll.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Action {
    /// Nothing; look again in a second.
    Wait,
    /// Call `step({code})`: the adapter can act (fill the code, press Continue).
    Step,
    /// A person must act: bring the window forward and show this line.
    Front(String),
    /// The page is done: close it.
    Close,
    /// Give up on the page (the line says why); the person can still type the code themselves.
    Fail(String),
}

/// Ticks a page may stay unreachable or loading before the loop gives up (one tick is a second).
const LOAD_TICKS: u32 = 90;
/// Consecutive `needs-input` ticks the adapter gets to move the page on: it steps for the first few,
/// then waits, then gives up.
const STEP_TICKS: u32 = 6;
const STUCK_TICKS: u32 = 45;

/// The poll state machine. Feed it each answer (`None` when the page did not answer).
#[derive(Debug, Default)]
pub struct Poll {
    last: Option<TaskKind>,
    last_detail: String,
    loading: u32,
    needs_input: u32,
}

impl Poll {
    pub fn next(&mut self, seen: Option<&TaskState>) -> Action {
        let Some(seen) = seen else {
            self.loading += 1;
            return if self.loading >= LOAD_TICKS { Action::Fail("the sign-in page did not load".to_owned()) } else { Action::Wait };
        };
        let changed = self.last != Some(seen.kind) || self.last_detail != seen.detail;
        if self.last != Some(seen.kind) {
            self.loading = 0;
            self.needs_input = 0;
        }
        self.last = Some(seen.kind);
        self.last_detail.clone_from(&seen.detail);
        match seen.kind {
            TaskKind::Loading => {
                self.loading += 1;
                if self.loading >= LOAD_TICKS { Action::Fail("the sign-in page did not load".to_owned()) } else { Action::Wait }
            }
            TaskKind::NeedsInput => {
                self.needs_input += 1;
                if self.needs_input <= STEP_TICKS {
                    Action::Step
                } else if self.needs_input >= STUCK_TICKS {
                    Action::Fail("the sign-in page did not move on".to_owned())
                } else {
                    Action::Wait
                }
            }
            TaskKind::YourTurn if changed => Action::Front(seen.detail.clone()),
            TaskKind::YourTurn => Action::Wait,
            TaskKind::Done => Action::Close,
            TaskKind::Error => Action::Fail(if seen.detail.is_empty() { "the sign-in page reported an error".to_owned() } else { seen.detail.clone() }),
        }
    }
}

// ----------------------------------------------------------------------------- the one run

struct Run {
    snap: InstallSnapshot,
    cancel: Option<Arc<Notify>>,
}

static RUN: LazyLock<Mutex<Run>> = LazyLock::new(|| Mutex::new(Run { snap: InstallSnapshot::default(), cancel: None }));

fn run_state() -> std::sync::MutexGuard<'static, Run> {
    RUN.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Records the event and tells the screen.
fn publish<R: Runtime>(app: &AppHandle<R>, event: &InstallEvent) {
    run_state().snap.apply(event);
    let _ = app.emit("install:event", event);
}

fn current_user() -> Option<String> {
    let name = std::env::var("USER")
        .or_else(|_| std::env::var("USERNAME"))
        .ok()
        .or_else(|| dirs::home_dir().and_then(|h| h.file_name().map(|n| n.to_string_lossy().into_owned())))?;
    valid_user(&name).then_some(name)
}

async fn fetch_all(plan: &[Fetch]) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(FETCH_TIMEOUT)
        .user_agent("kun-machine-install")
        .build()
        .map_err(|_| "Could not start the network client.".to_owned())?;
    for item in plan {
        match fetch_one(&client, item).await {
            Ok(()) => {}
            Err(why) if item.required => return Err(format!("Could not download {}: {why}", item.url)),
            Err(why) => tracing::debug!("optional install file {} skipped: {why}", item.url),
        }
    }
    Ok(())
}

async fn fetch_one(client: &reqwest::Client, item: &Fetch) -> Result<(), String> {
    let resp = client.get(&item.url).send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status().as_u16()));
    }
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    if bytes.is_empty() || bytes.len() > MAX_FILE_BYTES {
        return Err("empty or too large".to_owned());
    }
    let parent = item.dest.parent().ok_or("no folder")?;
    tokio::fs::create_dir_all(parent).await.map_err(|e| e.to_string())?;
    let tmp = item.dest.with_extension("part");
    tokio::fs::write(&tmp, &bytes).await.map_err(|e| e.to_string())?;
    tokio::fs::rename(&tmp, &item.dest).await.map_err(|e| e.to_string())
}

/// How a process ended.
struct Ended {
    success: bool,
    code: Option<i32>,
    /// The last lines that were not contract lines.
    tail: String,
}

/// Runs `program args…` with stdin null, calling `on_line` for every stdout and stderr line.
/// The child dies with the future (`kill_on_drop`), so a cancel or a timeout that drops it stops it.
async fn run_lines(program: &str, args: &[String], mut on_line: impl FnMut(&str) -> bool + Send) -> Result<Ended, String> {
    let mut child = crate::quiet::hidden(Command::new(program))
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("Could not start {program}: {e}"))?;
    let (tx, mut rx) = mpsc::channel::<String>(256);
    if let Some(out) = child.stdout.take() {
        let tx = tx.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(out).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if tx.send(line).await.is_err() {
                    break;
                }
            }
        });
    }
    if let Some(err) = child.stderr.take() {
        let tx = tx.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(err).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if tx.send(line).await.is_err() {
                    break;
                }
            }
        });
    }
    drop(tx);
    let mut tail: Vec<String> = Vec::new();
    while let Some(line) = rx.recv().await {
        if !on_line(&line) && !line.trim().is_empty() {
            tail.push(clip(&line, 300));
            if tail.len() > TAIL_LINES {
                tail.remove(0);
            }
        }
    }
    let status = child.wait().await.map_err(|e| e.to_string())?;
    Ok(Ended { success: status.success(), code: status.code(), tail: tail.join("\n") })
}

/// Follows the root run's log until `done`, publishing every contract line as it appears; returns the last
/// lines that were not contract lines (for an error message).
async fn tail_log<R: Runtime>(app: AppHandle<R>, log: PathBuf, done: Arc<AtomicBool>) -> String {
    use tokio::io::{AsyncReadExt, AsyncSeekExt};
    let mut offset: u64 = 0;
    let mut tail = LogTail::default();
    let mut other: Vec<String> = Vec::new();
    let mut handle = |line: &str| match parse_line(line) {
        Some(e) => publish(&app, &e),
        None if !line.trim().is_empty() => {
            other.push(clip(line, 300));
            if other.len() > TAIL_LINES {
                other.remove(0);
            }
        }
        None => {}
    };
    loop {
        let last = done.load(Ordering::SeqCst);
        if let Ok(mut f) = tokio::fs::File::open(&log).await
            && f.seek(std::io::SeekFrom::Start(offset)).await.is_ok()
        {
            let mut buf = Vec::new();
            if f.take(1 << 20).read_to_end(&mut buf).await.is_ok() {
                offset += buf.len() as u64;
                for line in tail.feed(&String::from_utf8_lossy(&buf)) {
                    handle(&line);
                }
            }
        }
        if last {
            if let Some(rest) = tail.finish() {
                handle(&rest);
            }
            break;
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
    }
    other.join("\n")
}

/// Runs the whole install. Every outcome is published as an event; the return value is only for the log.
async fn install_run<R: Runtime>(app: AppHandle<R>) {
    let Ok(machine) = crate::pack::machine_dir() else {
        publish(&app, &InstallEvent::Failed { message: "This computer has no home folder.".to_owned() });
        return;
    };
    let root = machine.join("bootstrap");
    let os = Os::current();
    let mut tasks = TaskRunner { app: app.clone(), root: root.clone(), stop: Arc::new(AtomicBool::new(false)), started: false };

    publish(&app, &InstallEvent::Stage { stage: Stage::Fetching });
    if let Err(message) = fetch_all(&fetch_plan(os, &root)).await {
        publish(&app, &InstallEvent::Failed { message });
        return;
    }

    if let Some(user) = current_user()
        && let log = privileged_log_path(&std::env::temp_dir(), &nonce())
        && let Some((program, args)) = privileged_command(os, &user, &log)
    {
        publish(&app, &InstallEvent::Stage { stage: Stage::Privileged });
        // Root writes the log into a folder it creates fresh (see `privileged_shell`); the app only reads it,
        // tailing it for live lines while the password dialog's command blocks (`osascript` answers at the end).
        let done = Arc::new(AtomicBool::new(false));
        let tailer = tokio::spawn(tail_log(app.clone(), log.clone(), done.clone()));
        let ended = tokio::time::timeout(PRIVILEGED_LIMIT, run_lines(&program, &args, |_| false)).await;
        done.store(true, Ordering::SeqCst);
        let log_tail = tailer.await.unwrap_or_default();
        match ended {
            Ok(Ok(e)) if e.success => {}
            Ok(Ok(e)) => {
                let tail = if log_tail.is_empty() { e.tail } else { format!("{}\n{}", log_tail, e.tail) };
                // The script itself may have said why (`FAILED:` is already published from the log).
                let failed = run_state().snap.stage == Stage::Failed;
                if !failed {
                    publish(&app, &InstallEvent::Failed { message: privileged_failure(&tail) });
                }
                return;
            }
            Ok(Err(message)) => {
                publish(&app, &InstallEvent::Failed { message });
                return;
            }
            Err(_) => {
                publish(&app, &InstallEvent::Failed { message: "The password step took too long.".to_owned() });
                return;
            }
        }
        // A root script that printed FAILED but exited 0 must not go on.
        if run_state().snap.stage == Stage::Failed {
            return;
        }
    } else if !matches!(os, Os::Windows) {
        publish(&app, &InstallEvent::Failed { message: "Could not tell which user to set up.".to_owned() });
        return;
    }

    publish(&app, &InstallEvent::Stage { stage: Stage::Bootstrap });
    let Some((program, args)) = user_command(os, &root) else {
        publish(&app, &InstallEvent::Failed { message: "The install script has no usable path.".to_owned() });
        return;
    };
    let mut finished = false;
    let ended = {
        let app2 = app.clone();
        let tasks = &mut tasks;
        let finished = &mut finished;
        tokio::time::timeout(
            BOOTSTRAP_LIMIT,
            run_lines(&program, &args, move |line| {
                let Some(event) = parse_line(line) else { return false };
                match &event {
                    InstallEvent::GhCode { code } => tasks.start(code),
                    InstallEvent::GhDone { .. } => tasks.stop(),
                    InstallEvent::Done | InstallEvent::Failed { .. } => *finished = true,
                    _ => {}
                }
                publish(&app2, &event);
                true
            }),
        )
        .await
    };
    tasks.stop();
    let failed = run_state().snap.stage == Stage::Failed;
    match ended {
        Ok(Ok(e)) => {
            if failed {
                // `FAILED:` already said why.
            } else if e.success && finished {
                tauri::async_runtime::spawn(crate::readiness::after_install(app.clone()));
            } else if e.success {
                publish(&app, &InstallEvent::Failed { message: "The install ended without saying it was done.".to_owned() });
            } else {
                let what = if e.tail.is_empty() { format!("exit code {}", e.code.map_or_else(|| "none".to_owned(), |c| c.to_string())) } else { e.tail };
                publish(&app, &InstallEvent::Failed { message: format!("The install stopped: {what}") });
            }
        }
        Ok(Err(message)) => publish(&app, &InstallEvent::Failed { message }),
        Err(_) => publish(&app, &InstallEvent::Failed { message: "The install took too long.".to_owned() }),
    }
}

/// Runs [`install_run`] until it ends or is cancelled, then leaves nothing running.
async fn install_supervised<R: Runtime>(app: AppHandle<R>, cancel: Arc<Notify>) {
    tokio::select! {
        () = install_run(app.clone()) => {}
        () = cancel.notified() => publish(&app, &InstallEvent::Failed { message: "Cancelled.".to_owned() }),
    }
    web::close_task(&app, GITHUB_TASK);
    let mut run = run_state();
    run.cancel = None;
    run.snap.running = false;
}

// ----------------------------------------------------------------------------- the task page

/// Opens and polls the task page for a device code; at most one at a time.
struct TaskRunner<R: Runtime> {
    app: AppHandle<R>,
    root: PathBuf,
    stop: Arc<AtomicBool>,
    started: bool,
}

impl<R: Runtime> TaskRunner<R> {
    fn start(&mut self, code: &str) {
        // A new code replaces the old page's loop.
        self.stop();
        let stop = Arc::new(AtomicBool::new(false));
        self.stop = stop.clone();
        self.started = true;
        let (app, root, code) = (self.app.clone(), self.root.clone(), code.to_owned());
        tauri::async_runtime::spawn(async move { task_loop(app, root, code, stop).await });
    }

    fn stop(&mut self) {
        if self.started {
            self.stop.store(true, Ordering::SeqCst);
        }
    }
}

/// The adapter and address of a task page: kun's own copy once kun is cloned, else the fetched one.
fn task_sources(kun: &Path, root: &Path, id: &str) -> (Option<String>, Option<TaskPage>) {
    let read_js = |dir: &Path| -> Option<String> {
        let path = dir.join(format!("{id}.js"));
        if std::fs::metadata(&path).ok()?.len() > MAX_ADAPTER_BYTES {
            return None;
        }
        std::fs::read_to_string(path).ok().filter(|s| !s.trim().is_empty())
    };
    let kun_dir = kun.join("scripts/web/tasks");
    let fetched = root.join("web/tasks");
    let adapter = read_js(&kun_dir).or_else(|| read_js(&fetched));
    let page = [kun_dir, fetched]
        .iter()
        .filter_map(|d| std::fs::read_to_string(d.join("index.json")).ok())
        .filter_map(|t| web::parse_task_index(&t).ok())
        .flat_map(IntoIterator::into_iter)
        .find(|p| p.id == id)
        .or_else(|| (id == GITHUB_TASK).then(|| TaskPage { id: id.to_owned(), url: GITHUB_DEVICE_URL.to_owned() }));
    (adapter, page)
}

async fn task_loop<R: Runtime>(app: AppHandle<R>, root: PathBuf, code: String, stop: Arc<AtomicBool>) {
    let (adapter, page) = task_sources(&crate::engine::kun_dir(), &root, GITHUB_TASK);
    let (Some(adapter), Some(page)) = (adapter, page) else {
        // No adapter yet: the person types the code themselves (the screen shows it).
        publish(&app, &InstallEvent::Task { state: TaskKind::YourTurn, detail: String::new() });
        return;
    };
    if let Err(e) = web::open_task(&app, &page, &adapter) {
        tracing::debug!("the sign-in page did not open: {e}");
        return;
    }
    let mut poll = Poll::default();
    while !stop.load(Ordering::SeqCst) {
        tokio::time::sleep(POLL_EVERY).await;
        if stop.load(Ordering::SeqCst) {
            break;
        }
        let seen = web::eval_task(&app, GITHUB_TASK, web::TASK_STATE_SCRIPT.to_owned()).await.ok().map(|v| task_state_from(&v));
        match poll.next(seen.as_ref()) {
            Action::Wait => {}
            Action::Step => {
                let _ = web::eval_task(&app, GITHUB_TASK, web::task_step_script(&json!({ "code": code }))).await;
            }
            Action::Front(detail) => {
                publish(&app, &InstallEvent::Task { state: TaskKind::YourTurn, detail });
                web::bring_to_front(&app);
            }
            Action::Close => break,
            Action::Fail(detail) => {
                publish(&app, &InstallEvent::Task { state: TaskKind::Error, detail });
                web::hide_task(&app, GITHUB_TASK);
                return;
            }
        }
    }
    web::close_task(&app, GITHUB_TASK);
    publish(&app, &InstallEvent::Task { state: TaskKind::Done, detail: String::new() });
}

// ----------------------------------------------------------------------------- commands

/// `install_start` — starts the install and returns at once; progress arrives on `install:event`. One run at a time.
#[tauri::command]
async fn install_start<R: Runtime>(app: AppHandle<R>) -> Result<(), InstallError> {
    let cancel = Arc::new(Notify::new());
    {
        let mut run = run_state();
        if run.snap.running {
            return Err(InstallError::Busy);
        }
        run.snap = InstallSnapshot { running: true, stage: Stage::Fetching, ..InstallSnapshot::default() };
        run.cancel = Some(cancel.clone());
    }
    tauri::async_runtime::spawn(install_supervised(app, cancel));
    Ok(())
}

/// `install_cancel` — stops the run that is going. True when one was.
#[tauri::command]
fn install_cancel() -> bool {
    match &run_state().cancel {
        Some(c) => {
            c.notify_one();
            true
        }
        None => false,
    }
}

/// `install_state` — what the screen shows, for a reload.
#[tauri::command]
fn install_state() -> InstallSnapshot {
    run_state().snap.clone()
}

/// `install_task_place` — lays the sign-in page over `rect` (the Install screen's box) when a person must act.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // a command takes its arguments by value
fn install_task_place<R: Runtime>(app: AppHandle<R>, rect: Rect) -> Result<(), InstallError> {
    web::place_task(&app, GITHUB_TASK, rect).map_err(|e| InstallError::Web(e.to_string()))
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("install")
        .invoke_handler(tauri::generate_handler![install_start, install_cancel, install_state, install_task_place])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
