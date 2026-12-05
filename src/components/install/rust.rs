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

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use serde::{Deserialize, Serialize};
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

use crate::{
    driver::DriverKind,
    readiness::RepairOutcome,
    web::{self, Rect, TaskPage},
};

/// The scripts, relative to `.claude/scripts/` in the kun repository.
const SCRIPTS_BASE: &str = "https://raw.githubusercontent.com/databayt/kun/main/.claude/scripts/";
/// The task adapters (`scripts/web/tasks/`), a different root of the same repository.
const TASKS_BASE: &str = "https://raw.githubusercontent.com/databayt/kun/main/scripts/web/tasks/";
const TASK_FILES: [&str; 5] = ["index.json", "github-device.js", "claude-login.js", "codex-device.js", "agy-login.js"];
/// The sign-in task pages a script may ask for with `AUTH:`.
const AUTH_TASKS: [&str; 3] = ["claude-login", "codex-device", "agy-login"];
/// The task page the install itself opens.
const GITHUB_TASK: &str = "github-device";
const GITHUB_DEVICE_URL: &str = "https://github.com/login/device";

const MAX_FILE_BYTES: usize = 512 * 1024;
const FETCH_TIMEOUT: Duration = Duration::from_secs(30);
/// Each phase may take this long (a Command Line Tools download alone can take a quarter of an hour).
const PRIVILEGED_LIMIT: Duration = Duration::from_mins(25);
const BOOTSTRAP_LIMIT: Duration = Duration::from_hours(1);
/// The brain's sign-in may wait fifteen minutes for the person; the script itself gives up then.
const BRAIN_LIMIT: Duration = Duration::from_mins(20);
/// The last lines the repair brain is shown.
const REPAIR_TAIL: usize = 40;
const POLL_EVERY: Duration = Duration::from_secs(1);
const MAX_ADAPTER_BYTES: u64 = 256 * 1024;
const TAIL_LINES: usize = 6;

// ----------------------------------------------------------------------------- types

/// The phases the scripts name in `PROGRESS:<phase>:<label>`, in the order the checklist shows them.
pub const PHASES: [&str; 6] = ["brain", "privileged", "foundation", "github", "agents", "kun"];

/// "Which AI do you use?": the person's answer, which is also the brain script's argument.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "install/types.ts")]
pub enum Pick {
    /// `ChatGPT`, through the Codex CLI.
    Codex,
    /// Claude, through Claude Code.
    Claude,
    /// Gemini, through Antigravity.
    Agy,
    /// No account: Kun uses opencode's free model.
    None,
}

impl Pick {
    /// The word the brain script takes.
    #[must_use]
    pub const fn arg(self) -> &'static str {
        match self {
            Self::Codex => "codex",
            Self::Claude => "claude",
            Self::Agy => "agy",
            Self::None => "none",
        }
    }

    /// The driver saved in Settings: `none` keeps opencode, the free one.
    #[must_use]
    pub const fn driver(self) -> DriverKind {
        match self {
            Self::Codex => DriverKind::Codex,
            Self::Claude => DriverKind::Claude,
            Self::Agy => DriverKind::Agy,
            Self::None => DriverKind::Opencode,
        }
    }
}

/// The task page that signs a driver in.
#[must_use]
pub fn task_for_driver(driver: &str) -> Option<&'static str> {
    match driver {
        "claude" => Some("claude-login"),
        "codex" => Some("codex-device"),
        "agy" => Some("agy-login"),
        _ => None,
    }
}

/// Where the run is.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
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

/// Where a failed step's supervised repair stands.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[ts(export, export_to = "install/types.ts")]
pub enum RepairState {
    /// Kun's AI is working on it.
    Fixing,
    /// The step holds now.
    Fixed,
    /// The brain could not fix it; `message` is its last line.
    Gave { message: String },
}

/// One thing that happened, in the order it happened.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
#[ts(export, export_to = "install/types.ts")]
pub enum InstallEvent {
    /// The app's own stage changed (fetching, the password step, the bootstrap).
    Stage { stage: Stage },
    /// `PROGRESS:<phase>:<label>`: a phase started; `phase` is one of [`PHASES`].
    Progress { phase: String, label: String },
    /// `STEP_OK:<id>`.
    StepOk { id: String },
    /// `STEP_FAIL:<id>:<message>`.
    StepFail { id: String, message: String },
    /// `BRAIN_READY:<driver>`: a driver can run headless now.
    BrainReady { driver: String },
    /// `AUTH:<task>:<url>:<code>`: a sign-in needs the person.
    Auth { task: String, url: String, code: Option<String> },
    /// `GH_CODE:<code>`: gh's device code is ready.
    GhCode { code: String },
    /// `GH_DONE:<login>`: gh is signed in.
    GhDone { login: String },
    /// `ORG:<status>`.
    Org { status: OrgStatus },
    /// `TOUCH:<label>`: a prompt the person saw.
    Touch { label: String },
    /// A task page's state; `yourTurn` and `error` carry the one line to show.
    Task { id: String, state: TaskKind, detail: String },
    /// A step's repair began (`fixing`), ended (`fixed`, `gave`), or was not tried (`null`).
    Repair { id: String, state: Option<RepairState> },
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
    /// The phase the step belongs to (one of [`PHASES`]); the checklist orders by it.
    pub phase: String,
    pub repair: Option<RepairState>,
}

/// The latest label of a phase that has started.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct PhaseView {
    pub phase: String,
    pub label: String,
}

/// The task page that needs the person.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct TaskView {
    pub id: String,
    pub state: TaskKind,
    pub detail: String,
}

/// A sign-in the person must finish: the link and the code, always shown.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct AuthView {
    pub task: String,
    pub url: String,
    pub code: Option<String>,
}

/// Everything the screen shows, rebuilt from the events; `install_state` hands it back after a reload.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "install/types.ts")]
pub struct InstallSnapshot {
    pub running: bool,
    pub stage: Stage,
    /// The latest phase to start (one of [`PHASES`]), empty before any.
    pub phase: String,
    pub label: String,
    /// Every phase that started, in checklist order.
    pub phases: Vec<PhaseView>,
    pub items: Vec<Item>,
    pub touches: u32,
    pub code: Option<String>,
    pub login: Option<String>,
    pub org: Option<OrgStatus>,
    /// Task pages that need the person right now.
    pub tasks: Vec<TaskView>,
    pub auth: Option<AuthView>,
    /// Drivers that can run headless now.
    pub brain: Vec<String>,
    /// The saved answer to "Which AI do you use?".
    pub pick: Option<Pick>,
    /// A run was cut short by a restart: the screen starts it again by itself.
    pub resume: bool,
    pub failure: Option<String>,
    /// Which script printed each phase last, so a step lands in its own phase when lanes run side by side.
    #[serde(skip)]
    #[ts(skip)]
    lane_phase: BTreeMap<String, String>,
}

impl InstallSnapshot {
    /// Folds one event in (from the bootstrap script).
    pub fn apply(&mut self, event: &InstallEvent) {
        self.apply_in("user", event);
    }

    /// Folds one event in; `lane` is the script it came from (`brain`, `privileged`, `user`).
    pub fn apply_in(&mut self, lane: &str, event: &InstallEvent) {
        match event {
            InstallEvent::Stage { stage } => self.stage = *stage,
            InstallEvent::Progress { phase, label } => {
                self.lane_phase.insert(lane.to_owned(), phase.clone());
                self.phase.clone_from(phase);
                self.label.clone_from(label);
                match self.phases.iter_mut().find(|p| &p.phase == phase) {
                    Some(p) => p.label.clone_from(label),
                    None => self.phases.push(PhaseView { phase: phase.clone(), label: label.clone() }),
                }
                self.phases.sort_by_key(|p| phase_rank(&p.phase));
            }
            InstallEvent::StepOk { id } => {
                let phase = self.phase_for(lane, id);
                self.put(id, &phase, true, None);
            }
            InstallEvent::StepFail { id, message } => {
                let phase = self.phase_for(lane, id);
                self.put(id, &phase, false, Some(message.clone()));
                if let Some(driver) = id.strip_prefix("brain.") {
                    self.clear_sign_in(driver);
                }
            }
            InstallEvent::BrainReady { driver } => {
                if !self.brain.contains(driver) {
                    self.brain.push(driver.clone());
                }
                self.clear_sign_in(driver);
            }
            InstallEvent::Auth { task, url, code } => {
                self.auth = Some(AuthView { task: task.clone(), url: url.clone(), code: code.clone() });
            }
            InstallEvent::GhCode { code } => self.code = Some(code.clone()),
            InstallEvent::GhDone { login } => {
                self.login = Some(login.clone());
                self.code = None;
                self.tasks.retain(|t| t.id != GITHUB_TASK);
            }
            InstallEvent::Org { status } => self.org = Some(*status),
            InstallEvent::Touch { .. } => self.touches += 1,
            InstallEvent::Task { id, state, detail } => {
                self.tasks.retain(|t| &t.id != id);
                if matches!(state, TaskKind::YourTurn | TaskKind::Error) {
                    self.tasks.push(TaskView { id: id.clone(), state: *state, detail: detail.clone() });
                }
            }
            InstallEvent::Repair { id, state } => {
                if let Some(row) = self.items.iter_mut().find(|i| &i.id == id)
                    && !row.ok
                {
                    row.repair.clone_from(state);
                    if matches!(state, Some(RepairState::Fixed)) {
                        row.ok = true;
                        row.message = None;
                    }
                }
            }
            InstallEvent::Done => {
                self.stage = Stage::Done;
                self.running = false;
                self.tasks.clear();
                self.auth = None;
                self.failure = None;
                self.resume = false;
            }
            InstallEvent::Failed { message } => {
                self.stage = Stage::Failed;
                self.running = false;
                self.tasks.clear();
                self.failure = Some(message.clone());
                self.resume = false;
            }
        }
    }

    /// The driver's sign-in is over (signed in, or given up): its link, code and page go.
    fn clear_sign_in(&mut self, driver: &str) {
        if let Some(task) = task_for_driver(driver) {
            self.tasks.retain(|t| t.id != task);
            if self.auth.as_ref().is_some_and(|a| a.task == task) {
                self.auth = None;
            }
        }
    }

    /// The phase a step belongs to: `brain.*` is always the brain's; else the last phase its script printed.
    fn phase_for(&self, lane: &str, id: &str) -> String {
        if id == "brain" || id.starts_with("brain.") {
            return "brain".to_owned();
        }
        self.lane_phase.get(lane).cloned().unwrap_or_else(|| match lane {
            "brain" => "brain".to_owned(),
            "privileged" => "privileged".to_owned(),
            _ => "foundation".to_owned(),
        })
    }

    fn put(&mut self, id: &str, phase: &str, ok: bool, message: Option<String>) {
        match self.items.iter_mut().find(|i| i.id == id) {
            Some(old) => {
                old.ok = ok;
                old.message = message;
                // A step that was being repaired and now holds says so.
                if ok && matches!(old.repair, Some(RepairState::Fixing | RepairState::Gave { .. })) {
                    old.repair = Some(RepairState::Fixed);
                }
            }
            None => self.items.push(Item { id: id.to_owned(), ok, message, phase: phase.to_owned(), repair: None }),
        }
    }

    /// Whether the person is needed on a sign-in right now (a page's your-turn line, or a link and code to use).
    #[must_use]
    pub fn needs_person(&self) -> bool {
        !self.tasks.is_empty() || self.auth.is_some()
    }
}

/// The position of a phase in the checklist; unknown names go last.
#[must_use]
pub fn phase_rank(phase: &str) -> usize {
    PHASES.iter().position(|p| *p == phase).unwrap_or(PHASES.len())
}

#[derive(Debug, thiserror::Error)]
pub enum InstallError {
    #[error("the install is already running")]
    Busy,
    #[error("choose which AI you use first")]
    NeedPick,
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

/// A phase name from `PROGRESS:`: one of [`PHASES`], or a number from an old script (the foundation).
fn phase_from(raw: &str) -> Option<&'static str> {
    let raw = raw.trim();
    if let Some(p) = PHASES.iter().find(|p| **p == raw) {
        return Some(p);
    }
    (!raw.is_empty() && raw.chars().all(|c| c.is_ascii_digit())).then_some("foundation")
}

/// A sign-in code a CLI prints: letters, digits and dashes (`XXXX-XXXXX`).
#[must_use]
pub fn valid_auth_code(code: &str) -> bool {
    (3..=16).contains(&code.len()) && code.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// `AUTH:<task>:<url>:<code>` (the code may be empty, the trailing colon is the contract's).
fn parse_auth(rest: &str) -> Option<InstallEvent> {
    let (task, tail) = rest.split_once(':')?;
    let task = task.trim();
    if !AUTH_TASKS.contains(&task) {
        return None;
    }
    let tail = tail.trim();
    // The url holds colons itself: the code is whatever follows the last one, unless that is part of the url.
    let (url, code) = match tail.rsplit_once(':') {
        Some((u, c)) if u.starts_with("https://") && !c.contains('/') => (u, c.trim()),
        _ => (tail, ""),
    };
    if !url.starts_with("https://") || url.len() > 2048 || url.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return None;
    }
    let code = match code {
        "" => None,
        c if valid_auth_code(c) => Some(c.to_owned()),
        _ => return None,
    };
    Some(InstallEvent::Auth { task: task.to_owned(), url: url.to_owned(), code })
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
            let (name, label) = rest.split_once(':')?;
            Some(InstallEvent::Progress { phase: phase_from(name)?.to_owned(), label: clip(label, 200) })
        }
        "BRAIN_READY" => {
            let driver = rest.split_whitespace().next().unwrap_or_default();
            matches!(driver, "opencode" | "codex" | "claude" | "agy").then(|| InstallEvent::BrainReady { driver: driver.to_owned() })
        }
        "AUTH" => parse_auth(rest),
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
        Os::Mac => &["bootstrap/brain-mac.sh", "bootstrap/from-app-mac.sh", "onboarding-mac.sh", "lib/zero-touch.sh", "lib/agents.sh"],
        Os::Linux => &["bootstrap/brain-linux.sh", "bootstrap/from-app-linux.sh", "onboarding-linux.sh", "lib/zero-touch.sh", "lib/agents.sh"],
        Os::Windows => &["bootstrap/brain-windows.ps1", "bootstrap/from-app-windows.ps1"],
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

/// The brain script's program and arguments: it takes the person's pick.
#[must_use]
pub fn brain_command(os: Os, root: &Path, pick: Pick) -> Option<(String, Vec<String>)> {
    match os {
        Os::Mac => Some(("/bin/bash".to_owned(), vec![root.join("bootstrap/brain-mac.sh").to_str()?.to_owned(), pick.arg().to_owned()])),
        Os::Linux => Some(("/bin/bash".to_owned(), vec![root.join("bootstrap/brain-linux.sh").to_str()?.to_owned(), pick.arg().to_owned()])),
        Os::Windows => Some((
            "powershell.exe".to_owned(),
            ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"]
                .iter()
                .map(|s| (*s).to_owned())
                .chain([root.join("bootstrap/brain-windows.ps1").to_str()?.to_owned(), "-Pick".to_owned(), pick.arg().to_owned()])
                .collect(),
        )),
    }
}

/// One of the scripts the run starts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lane {
    /// opencode, then the person's pick, signed in.
    Brain,
    /// The system password step.
    Privileged,
    /// The bootstrap as the person.
    User,
}

/// The order of the run: these start together right after the pick, then `then` starts once the privileged
/// step (when there is one) has ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RunPlan {
    pub parallel: Vec<Lane>,
    pub then: Lane,
}

/// pick, then the brain beside the privileged step, then the bootstrap. A finished privileged step (a resume)
/// and Windows (no password step) leave only the brain beside nothing.
#[must_use]
pub fn run_plan(os: Os, privileged_done: bool) -> RunPlan {
    let mut parallel = vec![Lane::Brain];
    if !matches!(os, Os::Windows) && !privileged_done {
        parallel.push(Lane::Privileged);
    }
    RunPlan { parallel, then: Lane::User }
}

/// Whether a failed step goes to the repair brain: the brain's own steps never do (it is the repairer), and an
/// id must be well formed. A person's step is refused by `readiness::repair_step` itself.
#[must_use]
pub fn should_repair(id: &str) -> bool {
    valid_step_id(id) && id != "brain" && !id.starts_with("brain.")
}

/// What the row shows once a repair outcome is in. `still_failing` is the step's probe after the repair.
#[must_use]
pub fn repair_view(outcome: &RepairOutcome, still_failing: bool) -> Option<RepairState> {
    match outcome {
        RepairOutcome::Ran { .. } if still_failing => Some(RepairState::Gave { message: "Kun's AI worked on this; it is checked again when the install ends.".to_owned() }),
        RepairOutcome::Ran { .. } => Some(RepairState::Fixed),
        RepairOutcome::Failed { message } => Some(RepairState::Gave { message: clip(message.lines().last().unwrap_or_default(), 300) }),
        // Nobody tried (no brain, a person's step, already tried): the plain failure text stands.
        RepairOutcome::Skipped { .. } | RepairOutcome::NoBrain => None,
    }
}

// ----------------------------------------------------------------------------- the saved stage (pure)

/// What survives a restart: the pick, which lanes finished, where the run was, its last line.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct InstallState {
    pub pick: Option<Pick>,
    /// Lanes that finished: `privileged` is never asked twice.
    pub done: BTreeSet<String>,
    pub stage: Stage,
    pub last_line: String,
}

impl InstallState {
    /// Notes what an event changes; true when the file is worth writing.
    pub fn observe(&mut self, event: &InstallEvent) -> bool {
        match event {
            InstallEvent::Stage { stage } => {
                self.stage = *stage;
                true
            }
            InstallEvent::Progress { label, .. } => {
                self.last_line.clone_from(label);
                true
            }
            InstallEvent::Done => {
                // A finished install starts clean next time: the password step is asked again.
                self.stage = Stage::Done;
                self.done.clear();
                true
            }
            InstallEvent::Failed { message } => {
                self.stage = Stage::Failed;
                self.last_line.clone_from(message);
                true
            }
            _ => false,
        }
    }

    /// Whether a restart should carry on by itself: the run was cut short mid-way.
    #[must_use]
    pub const fn resumable(&self) -> bool {
        self.pick.is_some() && matches!(self.stage, Stage::Fetching | Stage::Privileged | Stage::Bootstrap)
    }

    /// Puts what was saved on a fresh snapshot (before any run in this app session).
    pub fn hydrate(&self, snap: &mut InstallSnapshot) {
        snap.pick = self.pick;
        snap.resume = self.resumable();
        if self.stage == Stage::Failed && self.pick.is_some() {
            snap.stage = Stage::Failed;
            snap.failure = Some(self.last_line.clone());
        }
    }
}

const STATE_FILE: &str = "install-state.json";

/// The saved state in `dir`; defaults when absent or unreadable.
#[must_use]
pub fn load_state_in(dir: &Path) -> InstallState {
    std::fs::read_to_string(dir.join(STATE_FILE)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

/// Writes the state atomically.
///
/// # Errors
/// When the folder or file cannot be written.
pub fn save_state_in(dir: &Path, state: &InstallState) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join(format!("{STATE_FILE}.tmp"));
    std::fs::write(&tmp, serde_json::to_string_pretty(state).map_err(std::io::Error::other)?)?;
    std::fs::rename(tmp, dir.join(STATE_FILE))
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
    saved: InstallState,
    /// The saved file was read into the snapshot (once per app session).
    hydrated: bool,
}

static RUN: LazyLock<Mutex<Run>> =
    LazyLock::new(|| Mutex::new(Run { snap: InstallSnapshot::default(), cancel: None, saved: InstallState::default(), hydrated: false }));

fn run_state() -> std::sync::MutexGuard<'static, Run> {
    RUN.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Records the event and tells the screen. `lane` is the script it came from.
fn publish_from<R: Runtime>(app: &AppHandle<R>, lane: &str, event: &InstallEvent) {
    let write = {
        let mut run = run_state();
        run.snap.apply_in(lane, event);
        run.saved.observe(event).then(|| run.saved.clone())
    };
    if let Some(state) = write
        && let Ok(dir) = crate::pack::machine_dir()
        && let Err(e) = save_state_in(&dir, &state)
    {
        tracing::debug!("could not save the install state: {e}");
    }
    let _ = app.emit("install:event", event);
}

fn publish<R: Runtime>(app: &AppHandle<R>, event: &InstallEvent) {
    publish_from(app, "user", event);
}

/// A lane finished: a restart will not run it again.
fn mark_done(lane: &str) {
    let state = {
        let mut run = run_state();
        run.saved.done.insert(lane.to_owned());
        run.saved.clone()
    };
    if let Ok(dir) = crate::pack::machine_dir() {
        let _ = save_state_in(&dir, &state);
    }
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

/// Kills a child's whole process group when dropped before the child ended: a cancel or a timeout that
/// drops the run must not leave the script's own children (a `curl`, a `sleep` loop, an installer) behind.
struct GroupKill(Option<u32>);

impl GroupKill {
    fn disarm(&mut self) {
        self.0 = None;
    }
}

impl Drop for GroupKill {
    fn drop(&mut self) {
        let Some(pid) = self.0 else { return };
        kill_group(pid);
    }
}

/// The program and arguments that end the group led by `pid` (it is its own group: `process_group(0)`).
#[must_use]
pub fn kill_group_command(pid: u32, hard: bool) -> (&'static str, Vec<String>) {
    if cfg!(windows) {
        ("taskkill", vec!["/PID".to_owned(), pid.to_string(), "/T".to_owned(), "/F".to_owned()])
    } else {
        ("kill", vec!["-s".to_owned(), if hard { "KILL" } else { "TERM" }.to_owned(), "--".to_owned(), format!("-{pid}")])
    }
}

fn kill_group(pid: u32) {
    let run = move |hard: bool| {
        let (program, args) = kill_group_command(pid, hard);
        let _ = crate::quiet::hidden(std::process::Command::new(program)).args(args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
    };
    run(false);
    if !cfg!(windows) {
        // What ignored the polite signal goes a moment later; nothing waits for it.
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(2));
            run(true);
        });
    }
}

/// Runs `program args…` with stdin null, in its own process group, calling `on_line` for every stdout and stderr line.
/// The child (and its group) dies with the future, so a cancel or a timeout that drops it stops all of it.
async fn run_lines(program: &str, args: &[String], mut on_line: impl FnMut(&str) -> bool + Send) -> Result<Ended, String> {
    let mut cmd = crate::quiet::hidden(Command::new(program));
    cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    #[cfg(unix)]
    cmd.process_group(0);
    let mut child = cmd.spawn().map_err(|e| format!("Could not start {program}: {e}"))?;
    let mut group = GroupKill(child.id());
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
    group.disarm();
    Ok(Ended { success: status.success(), code: status.code(), tail: tail.join("\n") })
}

/// Follows the root run's log until `done`, publishing every contract line as it appears; returns the last
/// lines that were not contract lines (for an error message).
async fn tail_log<R: Runtime>(app: AppHandle<R>, log: PathBuf, done: Arc<AtomicBool>, hub: Arc<Hub<R>>) -> String {
    use tokio::io::{AsyncReadExt, AsyncSeekExt};
    let mut offset: u64 = 0;
    let mut tail = LogTail::default();
    let mut other: Vec<String> = Vec::new();
    let mut handle = |line: &str| {
        hub.log(line);
        match parse_line(line) {
            Some(e) => {
                hub.on_event(&e);
                publish_from(&app, "privileged", &e);
            }
            None if !line.trim().is_empty() => {
                other.push(clip(line, 300));
                if other.len() > TAIL_LINES {
                    other.remove(0);
                }
            }
            None => {}
        }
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

// ----------------------------------------------------------------------------- supervised repair (CONTRACT section 6)

/// The end of the run's log and the repairs running beside it; dropping it (a cancel, a failure) stops them.
struct Hub<R: Runtime> {
    app: AppHandle<R>,
    tail: Mutex<VecDeque<String>>,
    handles: Mutex<Vec<tauri::async_runtime::JoinHandle<()>>>,
}

impl<R: Runtime> Hub<R> {
    fn new(app: AppHandle<R>) -> Arc<Self> {
        Arc::new(Self { app, tail: Mutex::new(VecDeque::new()), handles: Mutex::new(Vec::new()) })
    }

    /// Keeps the last lines any script printed.
    fn log(&self, line: &str) {
        let mut tail = self.tail.lock().unwrap_or_else(PoisonError::into_inner);
        if !line.trim().is_empty() {
            tail.push_back(clip(line, 300));
        }
        while tail.len() > REPAIR_TAIL {
            tail.pop_front();
        }
    }

    fn tail_text(&self) -> String {
        self.tail.lock().unwrap_or_else(PoisonError::into_inner).iter().cloned().collect::<Vec<_>>().join("\n")
    }

    /// A failed step goes to the repair brain while the run goes on.
    fn on_event(self: &Arc<Self>, event: &InstallEvent) {
        let InstallEvent::StepFail { id, .. } = event else { return };
        if !should_repair(id) {
            return;
        }
        let (hub, id) = (self.clone(), id.clone());
        let handle = tauri::async_runtime::spawn(async move { hub.repair(&id).await });
        self.handles.lock().unwrap_or_else(PoisonError::into_inner).push(handle);
    }

    async fn repair(&self, id: &str) {
        let say = |state: Option<RepairState>| publish_from(&self.app, "user", &InstallEvent::Repair { id: id.to_owned(), state });
        say(Some(RepairState::Fixing));
        let outcome = crate::readiness::repair_step(id, &self.tail_text()).await;
        // No proof yet that it held: during the install the readiness state is often missing (kun not cloned) or
        // stale, and `step_failing` reads "not failing" for both. Only a later STEP_OK:<id> marks the row fixed;
        // the doctor after DONE gives the verdict for the rest.
        let still_failing = true;
        // A STEP_OK that arrived meanwhile already marked the row; `apply` keeps a held step held.
        say(repair_view(&outcome, still_failing));
    }
}

impl<R: Runtime> Drop for Hub<R> {
    fn drop(&mut self) {
        for h in self.handles.lock().unwrap_or_else(PoisonError::into_inner).drain(..) {
            h.abort();
        }
    }
}

// ----------------------------------------------------------------------------- the run

/// The brain lane: `brain-*.sh <pick>` as the person. A failure here is a row, never the end of the install
/// (opencode is the floor; the pick is a bonus).
async fn brain_lane<R: Runtime>(app: AppHandle<R>, root: PathBuf, os: Os, pick: Pick, tasks: Tasks<R>, hub: Arc<Hub<R>>) {
    let Some((program, args)) = brain_command(os, &root, pick) else {
        publish_from(&app, "brain", &InstallEvent::StepFail { id: "brain".to_owned(), message: "The AI helper script has no usable path.".to_owned() });
        return;
    };
    let app2 = app.clone();
    let tasks2 = tasks.clone();
    let ended = tokio::time::timeout(
        BRAIN_LIMIT,
        run_lines(&program, &args, move |line| {
            hub.log(line);
            let Some(event) = parse_line(line) else { return false };
            let event = match event {
                // The brain's own end is not the install's: it is one row.
                InstallEvent::Failed { message } => InstallEvent::StepFail { id: "brain".to_owned(), message },
                InstallEvent::Done | InstallEvent::GhCode { .. } | InstallEvent::GhDone { .. } | InstallEvent::Org { .. } => return true,
                e => e,
            };
            match &event {
                InstallEvent::Auth { task, url, code } => tasks2.start(TaskJob::auth(task, url, code.as_deref())),
                InstallEvent::BrainReady { driver } => {
                    if let Some(t) = task_for_driver(driver) {
                        tasks2.stop(t);
                    }
                }
                InstallEvent::StepFail { id, .. } => {
                    if let Some(t) = id.strip_prefix("brain.").and_then(task_for_driver) {
                        tasks2.stop(t);
                    }
                }
                _ => {}
            }
            hub.on_event(&event);
            publish_from(&app2, "brain", &event);
            true
        }),
    )
    .await;
    match ended {
        Ok(Ok(e)) if !e.success => {
            let what = if e.tail.is_empty() { format!("exit code {}", e.code.map_or_else(|| "none".to_owned(), |c| c.to_string())) } else { e.tail };
            publish_from(&app, "brain", &InstallEvent::StepFail { id: "brain".to_owned(), message: format!("The AI helper stopped: {what}") });
        }
        Ok(Ok(_)) => {}
        Ok(Err(message)) => publish_from(&app, "brain", &InstallEvent::StepFail { id: "brain".to_owned(), message }),
        Err(_) => publish_from(&app, "brain", &InstallEvent::StepFail { id: "brain".to_owned(), message: "The AI helper sign-in took too long.".to_owned() }),
    }
    tasks.stop_all_brain();
    mark_done("brain");
}

/// The privileged lane. `Ok` when it ended well or there was none; on `Err` the failure is published.
async fn privileged_lane<R: Runtime>(app: AppHandle<R>, os: Os, hub: Arc<Hub<R>>) -> Result<(), ()> {
    if let Some(user) = current_user()
        && let log = privileged_log_path(&std::env::temp_dir(), &nonce())
        && let Some((program, args)) = privileged_command(os, &user, &log)
    {
        publish(&app, &InstallEvent::Stage { stage: Stage::Privileged });
        // Root writes the log into a folder it creates fresh (see `privileged_shell`); the app only reads it,
        // tailing it for live lines while the password dialog's command blocks (`osascript` answers at the end).
        let done = Arc::new(AtomicBool::new(false));
        let tailer = tokio::spawn(tail_log(app.clone(), log.clone(), done.clone(), hub));
        let ended = tokio::time::timeout(PRIVILEGED_LIMIT, run_lines(&program, &args, |_| false)).await;
        done.store(true, Ordering::SeqCst);
        let log_tail = tailer.await.unwrap_or_default();
        match ended {
            Ok(Ok(e)) if e.success => {}
            Ok(Ok(e)) => {
                let tail = if log_tail.is_empty() { e.tail } else { format!("{}\n{}", log_tail, e.tail) };
                // The script itself may have said why (`FAILED:` is already published from the log).
                if run_state().snap.stage != Stage::Failed {
                    publish(&app, &InstallEvent::Failed { message: privileged_failure(&tail) });
                }
                return Err(());
            }
            Ok(Err(message)) => {
                publish(&app, &InstallEvent::Failed { message });
                return Err(());
            }
            Err(_) => {
                publish(&app, &InstallEvent::Failed { message: "The password step took too long.".to_owned() });
                return Err(());
            }
        }
        // A root script that printed FAILED but exited 0 must not go on.
        if run_state().snap.stage == Stage::Failed {
            return Err(());
        }
        mark_done("privileged");
        Ok(())
    } else if !matches!(os, Os::Windows) {
        publish(&app, &InstallEvent::Failed { message: "Could not tell which user to set up.".to_owned() });
        Err(())
    } else {
        Ok(())
    }
}

/// The user lane: the bootstrap. `Ok(true)` when it ended well and said `DONE` (the caller publishes it once the
/// brain lane is over too); a failure is published here.
async fn user_lane<R: Runtime>(app: AppHandle<R>, root: &Path, os: Os, tasks: Tasks<R>, hub: Arc<Hub<R>>) -> bool {
    publish(&app, &InstallEvent::Stage { stage: Stage::Bootstrap });
    let Some((program, args)) = user_command(os, root) else {
        publish(&app, &InstallEvent::Failed { message: "The install script has no usable path.".to_owned() });
        return false;
    };
    let finished = Arc::new(AtomicBool::new(false));
    let ended = {
        let app2 = app.clone();
        let tasks = tasks.clone();
        let finished = finished.clone();
        tokio::time::timeout(
            BOOTSTRAP_LIMIT,
            run_lines(&program, &args, move |line| {
                hub.log(line);
                let Some(event) = parse_line(line) else { return false };
                match &event {
                    InstallEvent::GhCode { code } => tasks.start(TaskJob::github(code)),
                    InstallEvent::GhDone { .. } => tasks.stop(GITHUB_TASK),
                    InstallEvent::Done => {
                        // `DONE` is published once, after the AI helper's sign-in is over too.
                        finished.store(true, Ordering::SeqCst);
                        return true;
                    }
                    InstallEvent::Failed { .. } => finished.store(true, Ordering::SeqCst),
                    _ => {}
                }
                hub.on_event(&event);
                publish_from(&app2, "user", &event);
                true
            }),
        )
        .await
    };
    tasks.stop(GITHUB_TASK);
    let failed = run_state().snap.stage == Stage::Failed;
    let finished = finished.load(Ordering::SeqCst);
    match ended {
        Ok(Ok(e)) => {
            if failed {
                // `FAILED:` already said why.
            } else if e.success && finished {
                return true;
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
    false
}

/// Settings keep the pick as the driver; `none` keeps opencode, the free one.
fn store_pick(pick: Pick) {
    let Ok(dir) = crate::pack::machine_dir() else { return };
    let mut settings = crate::settings::load_in(&dir).unwrap_or_default();
    settings.driver = pick.driver();
    if let Err(e) = crate::settings::save_in(&dir, settings) {
        tracing::debug!("could not save the driver: {e}");
    }
}

/// Runs the whole install. Every outcome is published as an event.
async fn install_run<R: Runtime>(app: AppHandle<R>, pick: Pick) {
    let Ok(machine) = crate::pack::machine_dir() else {
        publish(&app, &InstallEvent::Failed { message: "This computer has no home folder.".to_owned() });
        return;
    };
    let root = machine.join("bootstrap");
    let os = Os::current();
    crate::readiness::repairs_reset();
    store_pick(pick);
    let hub = Hub::new(app.clone());
    let tasks = Tasks::new(app.clone(), root.clone());

    publish(&app, &InstallEvent::Stage { stage: Stage::Fetching });
    if let Err(message) = fetch_all(&fetch_plan(os, &root)).await {
        publish(&app, &InstallEvent::Failed { message });
        return;
    }

    let plan = run_plan(os, run_state().saved.done.contains("privileged"));
    // The brain and the password step start together; the bootstrap follows the password step.
    let brain = brain_lane(app.clone(), root.clone(), os, pick, tasks.clone(), hub.clone());
    let chain = {
        let (app, root, tasks, hub) = (app.clone(), root.clone(), tasks.clone(), hub.clone());
        let privileged = plan.parallel.contains(&Lane::Privileged);
        async move {
            if privileged && privileged_lane(app.clone(), os, hub.clone()).await.is_err() {
                return false;
            }
            user_lane(app, &root, os, tasks, hub).await
        }
    };
    tokio::pin!(brain, chain);
    let mut brain_over = false;
    let ok = loop {
        tokio::select! {
            () = &mut brain, if !brain_over => brain_over = true,
            ok = &mut chain => break ok,
        }
    };
    if !ok {
        // The failure is published; the brain's sign-in is dropped with this function (its group is killed).
        return;
    }
    if !brain_over {
        brain.await;
    }
    publish(&app, &InstallEvent::Done);
    tauri::async_runtime::spawn(crate::readiness::after_install(app.clone()));
}

/// Runs [`install_run`] until it ends or is cancelled, then leaves nothing running.
async fn install_supervised<R: Runtime>(app: AppHandle<R>, pick: Pick, cancel: Arc<Notify>) {
    tokio::select! {
        () = install_run(app.clone(), pick) => {}
        () = cancel.notified() => publish(&app, &InstallEvent::Failed { message: "Cancelled.".to_owned() }),
    }
    for id in ALL_TASKS {
        web::close_task(&app, id);
    }
    let mut run = run_state();
    run.cancel = None;
    run.snap.running = false;
}

// ----------------------------------------------------------------------------- the task pages

/// Every task page this install can open.
const ALL_TASKS: [&str; 4] = [GITHUB_TASK, "claude-login", "codex-device", "agy-login"];

/// One task page to open and drive.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TaskJob {
    pub id: String,
    /// The sign-in address the script printed (https), or `None` to use the task index's.
    pub url: Option<String>,
    /// The input `step()` gets: `{code}` when there is a code, else `{}`.
    pub input: serde_json::Value,
}

impl TaskJob {
    #[must_use]
    pub fn auth(task: &str, url: &str, code: Option<&str>) -> Self {
        Self { id: task.to_owned(), url: Some(url.to_owned()), input: code.map_or_else(|| json!({}), |c| json!({ "code": c })) }
    }

    #[must_use]
    pub fn github(code: &str) -> Self {
        Self { id: GITHUB_TASK.to_owned(), url: None, input: json!({ "code": code }) }
    }
}

struct TasksInner {
    stops: Mutex<BTreeMap<String, Arc<AtomicBool>>>,
}

impl Drop for TasksInner {
    fn drop(&mut self) {
        for stop in self.stops.lock().unwrap_or_else(PoisonError::into_inner).values() {
            stop.store(true, Ordering::SeqCst);
        }
    }
}

/// Opens and polls task pages, at most one per id; every lane shares one.
struct Tasks<R: Runtime> {
    app: AppHandle<R>,
    root: PathBuf,
    inner: Arc<TasksInner>,
}

impl<R: Runtime> Clone for Tasks<R> {
    fn clone(&self) -> Self {
        Self { app: self.app.clone(), root: self.root.clone(), inner: self.inner.clone() }
    }
}

impl<R: Runtime> Tasks<R> {
    fn new(app: AppHandle<R>, root: PathBuf) -> Self {
        Self { app, root, inner: Arc::new(TasksInner { stops: Mutex::new(BTreeMap::new()) }) }
    }

    fn start(&self, job: TaskJob) {
        // A new request for the same page replaces the old loop.
        self.stop(&job.id);
        let stop = Arc::new(AtomicBool::new(false));
        self.inner.stops.lock().unwrap_or_else(PoisonError::into_inner).insert(job.id.clone(), stop.clone());
        let (app, root) = (self.app.clone(), self.root.clone());
        tauri::async_runtime::spawn(async move { task_loop(app, root, job, stop).await });
    }

    fn stop(&self, id: &str) {
        if let Some(stop) = self.inner.stops.lock().unwrap_or_else(PoisonError::into_inner).remove(id) {
            stop.store(true, Ordering::SeqCst);
        }
    }

    /// The brain's sign-in pages end with its lane.
    fn stop_all_brain(&self) {
        for id in AUTH_TASKS {
            self.stop(id);
        }
    }
}

/// The adapter and address of a task page: kun's own copy once kun is cloned, else the fetched one. The
/// address is the one the script printed when it gave one, else the task index's, else GitHub's own.
fn task_sources(kun: &Path, root: &Path, id: &str, url: Option<&str>) -> (Option<String>, Option<TaskPage>) {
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
    let page = url
        .filter(|u| u.starts_with("https://") && web::valid_task_id(id))
        .map(|u| TaskPage { id: id.to_owned(), url: u.to_owned() })
        .or_else(|| {
            [kun_dir, fetched]
                .iter()
                .filter_map(|d| std::fs::read_to_string(d.join("index.json")).ok())
                .filter_map(|t| web::parse_task_index(&t).ok())
                .flat_map(IntoIterator::into_iter)
                .find(|p| p.id == id)
        })
        .or_else(|| (id == GITHUB_TASK).then(|| TaskPage { id: id.to_owned(), url: GITHUB_DEVICE_URL.to_owned() }));
    (adapter, page)
}

async fn task_loop<R: Runtime>(app: AppHandle<R>, root: PathBuf, job: TaskJob, stop: Arc<AtomicBool>) {
    let id = job.id.clone();
    let say = |state: TaskKind, detail: &str| publish(&app, &InstallEvent::Task { id: id.clone(), state, detail: detail.to_owned() });
    let (adapter, page) = task_sources(&crate::engine::kun_dir(), &root, &id, job.url.as_deref());
    let (Some(adapter), Some(page)) = (adapter, page) else {
        // No adapter or address: the screen shows the code and the link, big, with Copy.
        say(TaskKind::Error, "The sign-in page could not be loaded here. Use the link and the code on this screen.");
        return;
    };
    if let Err(e) = web::open_task(&app, &page, &adapter) {
        tracing::debug!("the sign-in page did not open: {e}");
        say(TaskKind::Error, "The sign-in page did not open. Use the link and the code on this screen.");
        return;
    }
    let mut poll = Poll::default();
    while !stop.load(Ordering::SeqCst) {
        tokio::time::sleep(POLL_EVERY).await;
        if stop.load(Ordering::SeqCst) {
            break;
        }
        let seen = web::eval_task(&app, &id, web::TASK_STATE_SCRIPT.to_owned()).await.ok().map(|v| task_state_from(&v));
        match poll.next(seen.as_ref()) {
            Action::Wait => {}
            Action::Step => {
                let _ = web::eval_task(&app, &id, web::task_step_script(&job.input)).await;
            }
            Action::Front(detail) => {
                say(TaskKind::YourTurn, &detail);
                web::bring_to_front(&app);
            }
            Action::Close => break,
            Action::Fail(detail) => {
                say(TaskKind::Error, &detail);
                web::hide_task(&app, &id);
                return;
            }
        }
    }
    web::close_task(&app, &id);
    say(TaskKind::Done, "");
}

// ----------------------------------------------------------------------------- commands

/// `install_start` — starts the install and returns at once; progress arrives on `install:event`. One run at a
/// time. `pick` is the answer to "Which AI do you use?"; without one the saved answer is used.
///
/// # Errors
/// When a run is going, or there is no answer yet.
#[tauri::command]
async fn install_start<R: Runtime>(app: AppHandle<R>, pick: Option<Pick>) -> Result<(), InstallError> {
    let cancel = Arc::new(Notify::new());
    let pick = {
        let mut run = run_state();
        if run.snap.running {
            return Err(InstallError::Busy);
        }
        let saved = crate::pack::machine_dir().map(|d| load_state_in(&d)).unwrap_or_default();
        let Some(pick) = pick.or(run.saved.pick).or(saved.pick) else { return Err(InstallError::NeedPick) };
        // The lanes that finished survive a restart; a new pick keeps them too (the password step is the same).
        let done = if run.saved.done.is_empty() { saved.done } else { run.saved.done.clone() };
        run.saved = InstallState { pick: Some(pick), done, stage: Stage::Fetching, last_line: String::new() };
        run.snap = InstallSnapshot { running: true, stage: Stage::Fetching, pick: Some(pick), ..InstallSnapshot::default() };
        run.hydrated = true;
        run.cancel = Some(cancel.clone());
        if let Ok(dir) = crate::pack::machine_dir() {
            let _ = save_state_in(&dir, &run.saved);
        }
        pick
    };
    tauri::async_runtime::spawn(install_supervised(app, pick, cancel));
    Ok(())
}

/// `install_cancel` — stops the run that is going. True when one was.
#[tauri::command(async)]
fn install_cancel() -> bool {
    match &run_state().cancel {
        Some(c) => {
            c.notify_one();
            true
        }
        None => false,
    }
}

/// `install_state` — what the screen shows, for a reload. The first read after the app starts folds in what
/// the last run saved (the pick, and whether a run was cut short).
#[tauri::command(async)]
fn install_state() -> InstallSnapshot {
    let mut run = run_state();
    if !run.hydrated && !run.snap.running {
        run.hydrated = true;
        if let Ok(dir) = crate::pack::machine_dir() {
            let saved = load_state_in(&dir);
            saved.hydrate(&mut run.snap);
            run.saved = saved;
        }
    }
    run.snap.clone()
}

/// `install_task_place` — lays a sign-in page over `rect` (the Install screen's box) when a person must act.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // a command takes its arguments by value
fn install_task_place<R: Runtime>(app: AppHandle<R>, id: String, rect: Rect) -> Result<(), InstallError> {
    if !ALL_TASKS.contains(&id.as_str()) {
        return Err(InstallError::Web(format!("unknown sign-in page {id}")));
    }
    web::place_task(&app, &id, rect).map_err(|e| InstallError::Web(e.to_string()))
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
