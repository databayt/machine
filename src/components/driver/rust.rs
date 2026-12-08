//! driver — runs a prompt through the agent CLI the teammate is already signed into.
//!
//! machine never proxies a model and never touches a login: it spawns the unmodified
//! `claude`, `codex`, `opencode`, `agy` or `hermes` binary on the owner's own machine and reads its JSON
//! event stream. The parsing is pure (`parse_line`) so it is tested against fixtures.

use std::{
    collections::HashMap,
    ffi::OsString,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{LazyLock, Mutex, PoisonError},
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, BufReader},
    process::Command,
};
use ts_rs::TS;

mod shim;
/// One small question to Claude beside a chat.
pub mod quick;

/// Which agent CLI runs the job.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "driver/types.ts")]
pub enum DriverKind {
    Claude,
    Codex,
    Opencode,
    /// Google Antigravity CLI.
    Agy,
    /// Hermes agent, one-shot mode only.
    Hermes,
    /// kun's free lane (`f`, `kun-free.sh`): Claude Code's CLI on a free model, same stream-json.
    Free,
    /// A web seat (a chat site driven inside the app, see the `web` feature): no binary, no argv. The
    /// seat is `Job::seat`; the spec form is `web:<id>` (see [`DriverKind::parse_spec`]).
    Web,
}

impl DriverKind {
    /// The drivers that are programs on disk. `Web` is not one, so it is never detected.
    pub const ALL: [Self; 6] = [
        Self::Claude,
        Self::Codex,
        Self::Opencode,
        Self::Agy,
        Self::Hermes,
        Self::Free,
    ];

    #[must_use]
    pub fn binary(self) -> &'static str {
        match self {
            Self::Claude => "claude",
            Self::Codex => "codex",
            Self::Opencode => "opencode",
            Self::Agy => "agy",
            Self::Hermes => "hermes",
            Self::Free => "kun-free.sh",
            Self::Web => "web",
        }
    }

    /// Reads a driver spec as a task's `driver=` or a caller writes it: a CLI name (`claude`, `free`, …) or a
    /// web seat (`web:chatgpt`). The seat id is a short lowercase word; anything else is `None`.
    #[must_use]
    pub fn parse_spec(spec: &str) -> Option<(Self, Option<String>)> {
        let spec = spec.trim().to_lowercase();
        if let Some(seat) = spec.strip_prefix("web:") {
            return crate::web::valid_seat_id(seat).then(|| (Self::Web, Some(seat.to_owned())));
        }
        let kind: Self = serde_json::from_value(Value::String(spec)).ok()?;
        Self::ALL.contains(&kind).then_some((kind, None))
    }

    /// Other names the same program is installed under (the `f` launcher for `kun-free.sh`).
    #[must_use]
    pub fn aliases(self) -> &'static [&'static str] {
        match self {
            Self::Free => &["f"],
            _ => &[],
        }
    }

    /// Whether the job speaks Claude Code's flags and stream-json events.
    #[must_use]
    pub fn claude_like(self) -> bool {
        matches!(self, Self::Claude | Self::Free)
    }
}

/// The program for `kind` in `dirs`, under its own name first, then its aliases.
pub(crate) fn find_driver(kind: DriverKind, dirs: &[PathBuf]) -> Option<PathBuf> {
    std::iter::once(kind.binary())
        .chain(kind.aliases().iter().copied())
        .find_map(|name| find_binary(name, dirs))
}

/// Whether a driver is usable on this machine.
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export, export_to = "driver/types.ts")]
pub struct DriverStatus {
    pub kind: DriverKind,
    pub installed: bool,
    pub path: Option<String>,
}

/// How much an agent may do on its own in a run. `Plan` makes the first answer a plan. `ReadOnly` is what the
/// chat bus asks of a reviewing agent: it may read and never change anything (Claude and Antigravity plan mode,
/// Codex `--sandbox read-only`, opencode's plan agent; Hermes has no such mode and refuses it).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "driver/types.ts")]
#[serde(rename_all = "lowercase")]
pub enum PermissionMode {
    #[default]
    Auto,
    Plan,
    ReadOnly,
}

impl PermissionMode {
    /// The allow-list for what the UI sends: `"plan"` and `"auto"`; anything else is auto.
    #[must_use]
    pub fn parse(raw: Option<&str>) -> Self {
        match raw {
            Some("plan") => Self::Plan,
            _ => Self::Auto,
        }
    }

    #[must_use]
    pub const fn flag(self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::Plan | Self::ReadOnly => "plan",
        }
    }

    /// Whether the run may not change anything.
    #[must_use]
    pub const fn read_only(self) -> bool {
        matches!(self, Self::ReadOnly)
    }
}

/// One unit of work: a prompt, where to run it, and which session to resume.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "driver/types.ts")]
pub struct Job {
    pub job_id: String,
    pub driver: DriverKind,
    pub prompt: String,
    pub cwd: String,
    pub session: Option<String>,
    pub timeout_secs: Option<u32>,
    /// Extra flags, already paired as `[flag, value, flag, value…]`. Only an allow-listed few
    /// are accepted (`--add-dir`, `--settings`, claude only); see [`args_for`].
    #[serde(default)]
    pub extra_args: Vec<String>,
    /// Environment for this one run (a profile's secrets). Never sent to or from JS.
    #[serde(default)]
    pub env: Vec<(String, String)>,
    /// Claude's `--permission-mode`; the other drivers ignore it.
    #[serde(default)]
    pub permission_mode: PermissionMode,
    /// The web seat a [`DriverKind::Web`] job asks (`chatgpt`, `deepseek`, `glm`, `gemini`, …).
    #[serde(default)]
    #[ts(optional)]
    pub seat: Option<String>,
}

/// What the UI sees while a job runs. Normalized across drivers.
#[derive(Debug, Clone, PartialEq, Serialize, TS)]
#[serde(tag = "kind", rename_all = "lowercase")]
#[ts(export, export_to = "driver/types.ts")]
pub enum Event {
    Started {
        session: String,
    },
    Text {
        text: String,
    },
    Tool {
        name: String,
        /// A short, credential-redacted argument (path, command head, url…), ≤120 chars.
        summary: Option<String>,
    },
    /// Which route one turn took: written by `chat::ask` right before the spawn.
    Route {
        driver: String,
        route: Option<String>,
        lane: Option<String>,
        model: Option<String>,
        effort: Option<String>,
        agent: Option<String>,
        permission: Option<String>,
        data_class: Option<String>,
        context: Option<String>,
    },
    /// What the CLI reported on start (claude `system/init`).
    Init {
        model: Option<String>,
        tools: Vec<String>,
        mcp: Vec<String>,
    },
    /// A rung of the fallback ladder was left for the next one.
    Fallback {
        from: String,
        to: String,
        reason: String,
    },
    /// Tokens, cost and time of the run; `null` where the driver does not report it.
    Usage {
        #[ts(type = "number | null")]
        input_tokens: Option<u64>,
        #[ts(type = "number | null")]
        output_tokens: Option<u64>,
        cost_usd: Option<f64>,
        #[ts(type = "number | null")]
        turns: Option<u64>,
        #[ts(type = "number | null")]
        ms: Option<u64>,
    },
    Done {
        session: Option<String>,
        ok: bool,
        result: Option<String>,
    },
    Error {
        message: String,
    },
}

#[derive(Debug, thiserror::Error)]
pub enum DriverError {
    #[error("{0} is not installed or not on PATH")]
    NotInstalled(&'static str),
    #[error("job is invalid: {0}")]
    Invalid(&'static str),
    #[error("could not start {0}: {1}")]
    Spawn(&'static str, std::io::Error),
    #[error("timed out after {0}s")]
    Timeout(u32),
}

impl Serialize for DriverError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

const DEFAULT_TIMEOUT_SECS: u32 = 30 * 60;
pub(crate) const MAX_PROMPT_BYTES: usize = 64 * 1024;
const MAX_EXTRA_ARGS: usize = 32;
/// The only flags a caller may add, each with one value.
const EXTRA_FLAGS: [&str; 6] = ["--add-dir", "--settings", "--mcp-config", "--model", "--effort", "--agent"];
/// Environment names a run may never override.
const PROTECTED_ENV: [&str; 6] = [
    "PATH",
    "HOME",
    "USERPROFILE",
    "SHELL",
    "NODE_OPTIONS",
    "CLAUDE_CONFIG_DIR",
];

/// The markers a running Claude Code session puts in its children's environment. When the app is
/// started from inside one (a terminal, the provision one-liner, an updater relaunch), every agent it
/// spawned inherited them: the agent took itself for a child session (transcript saving off) and was
/// handed the parent's messaging socket and token. No run of the app is anyone's child session.
const SESSION_MARKERS: [&str; 13] = [
    "CLAUDECODE",
    "CLAUDE_PID",
    "CLAUDE_EFFORT",
    "CLAUDE_CLIENT_PRESENCE_FILE",
    "CLAUDE_CODE_ENTRYPOINT",
    "CLAUDE_CODE_EXECPATH",
    "CLAUDE_CODE_SESSION_ID",
    "CLAUDE_CODE_SESSION_ATTENDED",
    "CLAUDE_CODE_CHILD_SESSION",
    "CLAUDE_CODE_CHILD_NOTES_DIR",
    "CLAUDE_CODE_BRIDGE_SESSION_ID",
    "CLAUDE_CODE_MESSAGING_SOCKET",
    "CLAUDE_CODE_MESSAGING_TOKEN",
];

/// The inherited names that are a parent session's markers, to drop from every spawned agent.
pub(crate) fn session_markers(inherited: impl Iterator<Item = String>) -> Vec<String> {
    inherited.filter(|k| SESSION_MARKERS.contains(&k.as_str())).collect()
}

/// The [`session_markers`] of this process's own environment.
pub(crate) fn own_session_markers() -> Vec<String> {
    session_markers(std::env::vars_os().filter_map(|(k, _)| k.into_string().ok()))
}

/// Apps launched from the Finder or Start menu get a minimal PATH, so look where
/// the CLIs' own installers put them before falling back to PATH.
pub(crate) fn search_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(home) = dirs::home_dir() {
        for sub in [
            ".local/bin",
            ".opencode/bin",
            ".npm-global/bin",
            ".bun/bin",
            ".cargo/bin",
        ] {
            dirs.push(home.join(sub));
        }
    }
    if cfg!(windows) {
        dirs.extend(windows_dirs(
            std::env::var_os("LOCALAPPDATA").map(PathBuf::from),
            std::env::var_os("USERPROFILE").map(PathBuf::from),
            std::env::var_os("APPDATA").map(PathBuf::from),
        ));
        // Git for Windows: bash.exe and the unix tools the launcher scripts use.
        dirs.extend(crate::terminal::git_dirs());
    }
    dirs.extend(unix_tool_dirs());
    if let Some(path) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&path));
    }
    dirs.extend(current_path_dirs());
    dirs
}

/// The folders on the PATH Windows would give a new program now: the machine's, then the person's. A running
/// app keeps the PATH it was started with, so a tool installed a moment ago is only on this one. They go
/// last: what the app already finds keeps its place. Empty elsewhere.
#[cfg(windows)]
pub(crate) fn current_path_dirs() -> Vec<PathBuf> {
    use winreg::{RegKey, enums};
    let read = |root, key: &str| RegKey::predef(root).open_subkey(key).and_then(|k| k.get_value::<String, _>("Path")).unwrap_or_default();
    let machine = read(enums::HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment");
    let person = read(enums::HKEY_CURRENT_USER, "Environment");
    [machine, person].iter().flat_map(|raw| registry_path_dirs(raw, |name| std::env::var(name).ok())).collect()
}

#[cfg(not(windows))]
pub(crate) fn current_path_dirs() -> Vec<PathBuf> {
    Vec::new()
}

/// A registry `Path` value as folders: split on `;`, quotes and blanks dropped, `%NAME%` filled from `var`.
/// An entry naming an unknown variable is dropped: it is no folder.
#[cfg_attr(not(windows), allow(dead_code))]
fn registry_path_dirs(raw: &str, var: impl Fn(&str) -> Option<String>) -> Vec<PathBuf> {
    raw.split(';')
        .map(|e| e.trim().trim_matches('"'))
        .filter(|e| !e.is_empty())
        .filter_map(|entry| {
            let mut out = String::new();
            let mut rest = entry;
            while let Some((before, after)) = rest.split_once('%') {
                let (name, tail) = after.split_once('%')?;
                out.push_str(before);
                out.push_str(&var(name)?);
                rest = tail;
            }
            out.push_str(rest);
            Some(PathBuf::from(out))
        })
        .collect()
}

/// Where Homebrew and the system keep their programs: `/opt/homebrew/bin` (Apple silicon),
/// `/usr/local/bin`, `/usr/bin`, and Linuxbrew on Linux. Windows has none of these folders (a
/// path like `/usr/bin` there would mean `C:\usr\bin`), so it gets none: its own installers' dirs
/// are in [`search_dirs`] and Git's unix tools come from `terminal::git_dirs`.
pub(crate) fn unix_tool_dirs() -> Vec<PathBuf> {
    if cfg!(windows) {
        return Vec::new();
    }
    let mut dirs: Vec<PathBuf> = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"].map(PathBuf::from).to_vec();
    if cfg!(target_os = "linux") {
        dirs.push(PathBuf::from("/home/linuxbrew/.linuxbrew/bin"));
    }
    dirs
}

/// `dirs` as a PATH value: existing folders only, each once, in order.
pub(crate) fn run_path(dirs: &[PathBuf]) -> std::ffi::OsString {
    let mut seen: Vec<&PathBuf> = Vec::new();
    for d in dirs {
        if d.is_dir() && !seen.contains(&d) {
            seen.push(d);
        }
    }
    std::env::join_paths(seen).unwrap_or_default()
}

/// Where the Windows installers put the CLIs: `%LOCALAPPDATA%\Programs\claude`,
/// `%USERPROFILE%\.local\bin` and the npm global `%APPDATA%\npm`.
fn windows_dirs(
    local_app_data: Option<PathBuf>,
    user_profile: Option<PathBuf>,
    app_data: Option<PathBuf>,
) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(p) = local_app_data {
        dirs.push(p.join("Programs").join("claude"));
        dirs.push(p.join("Programs"));
    }
    if let Some(p) = user_profile {
        dirs.push(p.join(".local").join("bin"));
    }
    if let Some(p) = app_data {
        dirs.push(p.join("npm"));
    }
    dirs
}

/// The file names to look for `name` under. Windows: npm also writes an extensionless Unix shell script
/// (`codex`) beside `codex.cmd`, and `CreateProcess` cannot run it, so only `.exe` then `.cmd` are tried; a
/// name that already carries an extension (`llama-server.exe`) is looked for as given. Elsewhere: the name.
/// A purely numeric tail (`python3.12`) is a version, not an extension, and a `.sh` (`kun-free.sh`) is a Unix script
/// Windows cannot start: there it is found only through a `.cmd` beside it, so the lane never shows as installed and fails.
#[must_use]
pub(crate) fn candidates(name: &str, windows: bool) -> Vec<String> {
    let has_ext = Path::new(name).extension().is_some_and(|e| e != "sh" && !e.to_string_lossy().chars().all(|c| c.is_ascii_digit()));
    if !windows || has_ext {
        return vec![name.to_owned()];
    }
    vec![format!("{name}.exe"), format!("{name}.cmd")]
}

/// The first of `candidates` in the first of `dirs` that has one.
pub(crate) fn pick_binary(name: &str, dirs: &[PathBuf], windows: bool) -> Option<PathBuf> {
    let names = candidates(name, windows);
    dirs.iter().find_map(|dir| names.iter().map(|n| dir.join(n)).find(|p| p.is_file()))
}

pub(crate) fn find_binary(name: &str, dirs: &[PathBuf]) -> Option<PathBuf> {
    pick_binary(name, dirs, cfg!(windows))
}

/// The program and leading arguments that really run a program `find_binary` returned: itself, except an
/// npm `.cmd` shim, which becomes node plus its script (a `.cmd` cannot take a prompt with line breaks).
/// Every spawn of a found CLI goes through this, inside `crate::quiet::hidden`.
#[must_use]
pub(crate) fn command_for(path: &Path) -> (PathBuf, Vec<OsString>) {
    command_for_in(path, &search_dirs())
}

/// [`command_for`] with the folders to find node in when the shim has none beside it.
#[must_use]
pub(crate) fn command_for_in(path: &Path, dirs: &[PathBuf]) -> (PathBuf, Vec<OsString>) {
    shim::command_for_in(path, dirs)
}

/// Which drivers are installed here. Being signed in is checked by running them.
#[must_use]
pub fn detect() -> Vec<DriverStatus> {
    let dirs = search_dirs();
    DriverKind::ALL
        .into_iter()
        .map(|kind| {
            let path = find_driver(kind, &dirs);
            DriverStatus {
                kind,
                installed: path.is_some(),
                path: path.map(|p| p.display().to_string()),
            }
        })
        .collect()
}

/// A model id the person or a CLI's own list may name: 1 to 128 characters of `[A-Za-z0-9._:/@#-]`, never
/// starting with `-` (it would read as a flag), never Fable (kun rule: it bills usage credits unattended).
#[must_use]
pub fn valid_model_id(m: &str) -> bool {
    (1..=128).contains(&m.len())
        && !m.starts_with('-')
        && !m.to_ascii_lowercase().contains("fable")
        && m.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | ':' | '/' | '@' | '#' | '-'))
}

/// An effort level as a CLI takes it: a short lowercase word (`low`, `high`, `xhigh`, `max`…). Whether a
/// driver supports it is [`args_for`]'s business; an odd one is dropped there, never an error.
#[must_use]
pub fn valid_effort(e: &str) -> bool {
    (1..=12).contains(&e.len()) && e.chars().all(|c| c.is_ascii_lowercase())
}

/// The value of `flag` in `[flag, value, …]` extras (the last one wins).
fn pair_value<'a>(extras: &'a [String], flag: &str) -> Option<&'a str> {
    extras.as_chunks::<2>().0.iter().rev().find(|p| p[0] == flag).map(|p| p[1].as_str())
}

/// Extra flags are `--add-dir <dir>` / `--settings <file>` pairs and only for claude-like drivers. The
/// other agents take a `--model <id>` and an `--effort <level>` (mapped in [`args_for`]) and nothing else;
/// the environment may not touch the variables that decide which binary or config runs.
fn validate_extras(job: &Job) -> Result<(), DriverError> {
    // Fable bills usage credits with no consent prompt and never runs unattended (kun rule),
    // so a model string naming it is refused for every driver, wherever it hides.
    let fable = |a: &String| a.to_ascii_lowercase().contains("fable");
    if job.extra_args.iter().any(fable) || job.env.iter().any(|(k, v)| fable(k) || fable(v)) {
        return Err(DriverError::Invalid("model"));
    }
    if !job.extra_args.is_empty() {
        let tame = |a: &String| a.len() <= 4096 && !a.chars().any(char::is_control);
        if job.driver == DriverKind::Web {
            return Err(DriverError::Invalid("extra args are claude-only"));
        }
        if job.extra_args.len() > MAX_EXTRA_ARGS
            || !job.extra_args.len().is_multiple_of(2)
            || !job.extra_args.iter().all(tame)
        {
            return Err(DriverError::Invalid("extra args"));
        }
        for pair in job.extra_args.as_chunks::<2>().0 {
            let ok = if job.driver.claude_like() {
                EXTRA_FLAGS.contains(&pair[0].as_str()) && !pair[1].is_empty() && !pair[1].starts_with('-')
            } else {
                // The other agents: a model and an effort, once each, nothing else.
                match pair[0].as_str() {
                    "--model" => valid_model_id(&pair[1]),
                    "--effort" => valid_effort(&pair[1]),
                    _ => false,
                }
            };
            if !ok {
                return Err(DriverError::Invalid(if job.driver.claude_like() { "extra args" } else { "extra args are claude-only" }));
            }
        }
        if !job.driver.claude_like() && ["--model", "--effort"].iter().any(|f| job.extra_args.as_chunks::<2>().0.iter().filter(|p| p[0] == *f).count() > 1) {
            return Err(DriverError::Invalid("extra args"));
        }
    }
    for (name, value) in &job.env {
        let name_ok = !name.is_empty()
            && name.len() <= 64
            && name
                .chars()
                .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
            && !PROTECTED_ENV.contains(&name.as_str())
            && !name.starts_with("LD_")
            && !name.starts_with("DYLD_");
        if !name_ok || value.len() > 8192 || value.contains('\0') {
            return Err(DriverError::Invalid("env"));
        }
    }
    Ok(())
}

/// The exact argv for a job. Pure, so it is unit-tested.
///
/// # Errors
/// When the prompt is empty or too large, or the session id has unsafe characters.
#[allow(clippy::too_many_lines)] // one arm per driver
pub fn args_for(job: &Job) -> Result<Vec<String>, DriverError> {
    if job.prompt.trim().is_empty() {
        return Err(DriverError::Invalid("empty prompt"));
    }
    if job.prompt.len() > MAX_PROMPT_BYTES {
        return Err(DriverError::Invalid("prompt too large"));
    }
    if let Some(s) = &job.session
        && !s
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(DriverError::Invalid("session id"));
    }
    validate_extras(job)?;
    // A web seat is not a process: nothing to spawn, `run` hands it to the web feature.
    if job.driver == DriverKind::Web {
        return Err(DriverError::Invalid("a web seat has no argv"));
    }
    // agy and hermes take the prompt as the value of their own flag, so they return early
    // (a value that starts with "-" is still read as the value, verified on both CLIs).
    match job.driver {
        // agy: `-p <prompt>` is print mode; stream-json is its NDJSON event stream.
        DriverKind::Agy => {
            let mut a: Vec<String> = ["-p", job.prompt.as_str(), "--output-format", "stream-json", "--mode", if job.permission_mode.read_only() { "plan" } else { "auto" }]
                .map(String::from)
                .to_vec();
            for flag in ["--model", "--effort"] {
                if let Some(v) = pair_value(&job.extra_args, flag).filter(|v| flag == "--model" || valid_effort(v)) {
                    a.extend([flag.to_string(), v.to_owned()]);
                }
            }
            if let Some(s) = &job.session {
                a.extend(["--conversation".to_string(), s.clone()]);
            }
            return Ok(a);
        }
        // hermes: `--oneshot=<prompt>` prints only the final text. It is attached with `=` so
        // a prompt starting with "-" is not read as a flag. Hermes only ever starts from the
        // owner's own click, same policy as codex: oneshot auto-bypasses approvals.
        DriverKind::Hermes => {
            if job.permission_mode.read_only() {
                return Err(DriverError::Invalid("hermes has no read-only mode"));
            }
            let mut a = Vec::new();
            if let Some(s) = &job.session {
                a.extend(["--resume".to_string(), s.clone()]);
            }
            // Hermes takes a model (`-m`) and no effort: an effort is dropped.
            if let Some(m) = pair_value(&job.extra_args, "--model") {
                a.extend(["-m".to_string(), m.to_owned()]);
            }
            a.push(format!("--oneshot={}", job.prompt));
            return Ok(a);
        }
        _ => {}
    }
    let mut args: Vec<String> = match job.driver {
        DriverKind::Claude | DriverKind::Free => {
            let mut a: Vec<String> = [
                "-p",
                "--output-format",
                "stream-json",
                "--verbose",
                "--permission-mode",
                job.permission_mode.flag(),
            ]
            .into_iter()
            .map(String::from)
            .collect();
            a.extend(job.extra_args.iter().cloned());
            if job.session.is_some() {
                a.push("--resume".into());
            }
            a
        }
        // Codex: workspace-write sandbox; docs discourage unattended ChatGPT-plan runs,
        // so machine only ever starts codex from the owner's own click.
        // A department's folder is not a git repo, and Codex refuses to start outside one ("Not inside a trusted
        // directory") unless told to skip that check; the sandbox still bounds what it may write.
        DriverKind::Codex => ["exec", "--json", "--skip-git-repo-check", "--sandbox", if job.permission_mode.read_only() { "read-only" } else { "workspace-write" }]
            .map(String::from)
            .to_vec(),
        // Opencode takes a model (`-m provider/model#variant`) and no effort: an effort is dropped.
        DriverKind::Opencode => {
            let mut a = vec!["run".to_string(), "--format".into(), "json".into()];
            if job.permission_mode.read_only() {
                a.extend(["--agent".to_string(), "plan".into()]);
            }
            if let Some(model) = pair_value(&job.extra_args, "--model") {
                a.extend(["-m".to_string(), model.to_owned()]);
            }
            if job.session.is_some() {
                a.push("--session".into());
            }
            a
        }
        DriverKind::Agy | DriverKind::Hermes | DriverKind::Web => unreachable!("returned above"),
    };
    if let Some(s) = &job.session {
        match job.driver {
            DriverKind::Codex => args.extend(["resume".to_string(), s.clone()]),
            _ => args.push(s.clone()),
        }
    }
    // Codex: `-m <model>` and `-c model_reasoning_effort="<effort>"`. After `resume <id>` they are the
    // subcommand's own options (`codex exec resume --help` lists both); before the `--` either way.
    if job.driver == DriverKind::Codex {
        if let Some(m) = pair_value(&job.extra_args, "--model") {
            args.extend(["-m".to_string(), m.to_owned()]);
        }
        if let Some(e) = pair_value(&job.extra_args, "--effort").filter(|e| valid_effort(e)) {
            args.extend(["-c".to_string(), format!("model_reasoning_effort=\"{e}\"")]);
        }
    }
    // `--` ends option parsing, so a prompt that starts with "-" is never read as a flag.
    args.push("--".into());
    args.push(job.prompt.clone());
    Ok(args)
}

/// Turns one line of a driver's JSON stream into zero or more events.
#[allow(clippy::too_many_lines)] // one arm per driver
#[must_use]
pub fn parse_line(kind: DriverKind, line: &str) -> Vec<Event> {
    let Ok(v) = serde_json::from_str::<Value>(line) else {
        return Vec::new();
    };
    let s = |v: &Value| v.as_str().map(str::to_owned);
    match kind {
        DriverKind::Claude | DriverKind::Free => match v["type"].as_str() {
            Some("system") if v["subtype"] == "init" => {
                let names = |key: &str, field: Option<&str>| -> Vec<String> {
                    v[key]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|x| match field {
                            Some(f) => s(&x[f]),
                            None => s(x),
                        })
                        .collect()
                };
                let mut out: Vec<Event> = s(&v["session_id"])
                    .map(|session| Event::Started { session })
                    .into_iter()
                    .collect();
                out.push(Event::Init {
                    model: s(&v["model"]),
                    tools: names("tools", None),
                    mcp: names("mcp_servers", Some("name")),
                });
                out
            }
            Some("assistant") => v["message"]["content"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(|part| match part["type"].as_str() {
                    Some("text") => s(&part["text"]).map(|text| Event::Text { text }),
                    Some("tool_use") => s(&part["name"]).map(|name| Event::Tool {
                        name,
                        summary: tool_summary(&part["input"]),
                    }),
                    _ => None,
                })
                .collect(),
            Some("result") => {
                let mut out = usage_event(
                    v["usage"]["input_tokens"].as_u64(),
                    v["usage"]["output_tokens"].as_u64(),
                    v["total_cost_usd"].as_f64(),
                    v["num_turns"].as_u64(),
                    v["duration_ms"].as_u64(),
                );
                out.push(Event::Done {
                    session: s(&v["session_id"]),
                    ok: v["is_error"] == false,
                    result: s(&v["result"]),
                });
                out
            }
            _ => Vec::new(),
        },
        DriverKind::Codex => match v["type"].as_str() {
            Some("thread.started") => s(&v["thread_id"])
                .map(|session| Event::Started { session })
                .into_iter()
                .collect(),
            Some("item.completed") => match v["item"]["type"].as_str() {
                Some("agent_message") => s(&v["item"]["text"])
                    .map(|text| Event::Text { text })
                    .into_iter()
                    .collect(),
                Some("command_execution") => vec![Event::Tool {
                    name: "shell".into(),
                    summary: tool_summary(&json!({ "command": v["item"]["command"] })),
                }],
                Some(other) => vec![Event::Tool {
                    name: other.to_owned(),
                    summary: None,
                }],
                None => Vec::new(),
            },
            Some("turn.completed") => {
                let mut out = usage_event(
                    v["usage"]["input_tokens"].as_u64(),
                    v["usage"]["output_tokens"].as_u64(),
                    None,
                    None,
                    None,
                );
                out.push(Event::Done {
                    session: None,
                    ok: true,
                    result: None,
                });
                out
            }
            Some("error") => s(&v["message"])
                .map(|message| Event::Error { message })
                .into_iter()
                .collect(),
            _ => Vec::new(),
        },
        // agy stream-json: `{"event":"result","result":{conversation_id,status,response,error,..}}`.
        // Only the result line is verified against a real run (the account was ineligible, so
        // the captured fixture is the ERROR form); other event names are ignored until seen.
        DriverKind::Agy => {
            if v["event"] != "result" {
                return Vec::new();
            }
            let r = &v["result"];
            let failed = r["status"] == "ERROR" || r["error"].as_str().is_some_and(|e| !e.is_empty());
            if failed {
                let message = s(&r["error"]).unwrap_or_else(|| "agy failed".into());
                return vec![Event::Error { message }];
            }
            let session = s(&r["conversation_id"]).filter(|c| !c.is_empty());
            let mut out = Vec::new();
            if let Some(text) = s(&r["response"]).filter(|t| !t.is_empty()) {
                out.push(Event::Text { text: text.clone() });
            }
            out.push(Event::Done { session, ok: true, result: s(&r["response"]) });
            out
        }
        // hermes prints plain text, not JSON: `hermes_events` handles the whole stdout.
        // A web seat has no stream: `web::run_seat` emits the events itself.
        DriverKind::Hermes | DriverKind::Web => Vec::new(),
        DriverKind::Opencode => match v["type"].as_str() {
            Some("error") => {
                let message = s(&v["error"]["data"]["message"])
                    .or_else(|| s(&v["error"]["name"]))
                    .unwrap_or_default();
                vec![Event::Error { message }]
            }
            Some("text") => s(&v["part"]["text"])
                .map(|text| Event::Text { text })
                .into_iter()
                .collect(),
            Some("tool_use") => s(&v["part"]["tool"])
                .map(|name| Event::Tool {
                    name,
                    summary: tool_summary(&v["part"]["state"]["input"]),
                })
                .into_iter()
                .collect(),
            // opencode closes a step with its token counts and cost.
            Some("step_finish") => usage_event(
                v["part"]["tokens"]["input"].as_u64(),
                v["part"]["tokens"]["output"].as_u64(),
                v["part"]["cost"].as_f64(),
                None,
                None,
            ),
            _ => Vec::new(),
        },
    }
}

/// One `usage` event, or none when the driver reported nothing at all.
fn usage_event(
    input_tokens: Option<u64>,
    output_tokens: Option<u64>,
    cost_usd: Option<f64>,
    turns: Option<u64>,
    ms: Option<u64>,
) -> Vec<Event> {
    if input_tokens.is_none() && output_tokens.is_none() && cost_usd.is_none() && turns.is_none() && ms.is_none() {
        return Vec::new();
    }
    vec![Event::Usage { input_tokens, output_tokens, cost_usd, turns, ms }]
}

/// The longest summary a tool event carries.
const SUMMARY_MAX: usize = 120;
/// A shell command is cut shorter: it is the likeliest place for a pasted secret.
const COMMAND_MAX: usize = 80;

/// A short, redacted argument of a tool call: the first of `file_path`, `path`, `command` (head),
/// `url`, `pattern`, `query` that is a non-empty string.
#[must_use]
pub fn tool_summary(input: &Value) -> Option<String> {
    let (key, raw) = ["file_path", "path", "command", "url", "pattern", "query"]
        .into_iter()
        .find_map(|k| input[k].as_str().filter(|v| !v.trim().is_empty()).map(|v| (k, v)))?;
    let flat = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    // Redact the whole text first, then cut: a cut can never split a secret into an unmatched half.
    let (clean, _) = crate::gate::redact::redact(&flat);
    let clean = crate::gate::redact::redact_summary(&clean);
    Some(clean.chars().take(if key == "command" { COMMAND_MAX } else { SUMMARY_MAX }).collect())
}

/// Hermes one-shot output is the final response as plain text with no events, so the whole
/// stdout becomes one text event followed by done.
#[must_use]
pub fn hermes_events(stdout: &str) -> Vec<Event> {
    let text = stdout.trim();
    let mut out = Vec::new();
    if !text.is_empty() {
        out.push(Event::Text { text: text.to_owned() });
    }
    out.push(Event::Done { session: None, ok: !text.is_empty(), result: (!text.is_empty()).then(|| text.to_owned()) });
    out
}

/// A run that points claude at a proxy (`ANTHROPIC_BASE_URL` in its env) must not inherit another
/// `ANTHROPIC_*` variable or the telemetry switch from the app's own environment: a stray
/// `ANTHROPIC_API_KEY` would be sent to the proxy, and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`
/// breaks it. Returns the inherited names to drop; a normal run drops nothing.
fn inherited_to_remove(job: &Job, inherited: impl Iterator<Item = String>) -> Vec<String> {
    if !job.driver.claude_like() || !job.env.iter().any(|(k, _)| k == "ANTHROPIC_BASE_URL") {
        return Vec::new();
    }
    inherited
        .filter(|k| k.starts_with("ANTHROPIC_") || k == "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC")
        .filter(|k| !job.env.iter().any(|(n, _)| n == k))
        .collect()
}

/// Runs a job to completion, calling `emit` for every event. Never panics on bad output.
///
/// # Errors
/// When the driver is missing, the job is invalid, the process cannot start, or it times out.
pub async fn run(job: &Job, mut emit: impl FnMut(Event) + Send) -> Result<(), DriverError> {
    // A seat records its own state (`web::run_seat`); an agent's run ends in a state here: a sign-in, usage-limit or
    // account error, or an answer, tells the readiness list.
    if job.driver == DriverKind::Web {
        return run_web(job, emit).await;
    }
    let mut watch = crate::chat::ready::Watch::default();
    let result = run_agent(job, |event| {
        watch.see(&event);
        emit(event);
    })
    .await;
    watch.finish(&crate::chat::ready::agent_target(job.driver));
    result
}

/// The most stderr kept from an agent that printed nothing on stdout.
const STDERR_KEEP: u64 = 4 * 1024;

/// The last non-empty line of an agent's stderr, with credentials taken out (the redaction the gate uses).
#[must_use]
pub fn stderr_error(stderr: &str) -> Option<String> {
    let line = stderr.lines().map(str::trim).rev().find(|l| !l.is_empty())?;
    let (clean, _) = crate::gate::redact::redact(line);
    Some(clean.chars().take(400).collect())
}

async fn run_agent(job: &Job, mut emit: impl FnMut(Event) + Send) -> Result<(), DriverError> {
    let bin = find_driver(job.driver, &search_dirs())
        .ok_or(DriverError::NotInstalled(job.driver.binary()))?;
    let args = args_for(job)?;
    if !Path::new(&job.cwd).is_dir() {
        return Err(DriverError::Invalid("cwd is not a folder"));
    }
    let (program, lead) = command_for(&bin);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    for key in inherited_to_remove(job, std::env::vars_os().filter_map(|(k, _)| k.into_string().ok())) {
        cmd.env_remove(key);
    }
    for key in own_session_markers() {
        cmd.env_remove(key);
    }
    // A Finder launch hands the app a bare PATH (`/usr/bin:/bin:…`), so the run's own tools (node,
    // ffmpeg, blender under /opt/homebrew/bin) were missing. Give it the same dirs the CLI was found in.
    cmd.env("PATH", run_path(&search_dirs()));
    let mut child = cmd
        .args(&lead)
        .args(&args)
        .current_dir(&job.cwd)
        .envs(job.env.iter().map(|(k, v)| (k, v)))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| DriverError::Spawn(job.driver.binary(), e))?;

    let stdout = child
        .stdout
        .take()
        .ok_or(DriverError::Invalid("no stdout"))?;
    // At most 4 KB of stderr are kept, read beside stdout so a full pipe never stalls the agent; they are used only
    // when stdout stays empty (Hermes prints its sign-in error there).
    let stderr_task = child.stderr.take().map(|mut err| {
        tokio::spawn(async move {
            let mut kept = Vec::new();
            let _ = (&mut err).take(STDERR_KEEP).read_to_end(&mut kept).await;
            let _ = tokio::io::copy(&mut err, &mut tokio::io::sink()).await;
            String::from_utf8_lossy(&kept).into_owned()
        })
    });
    let mut lines = BufReader::new(stdout).lines();
    let secs = job.timeout_secs.unwrap_or(DEFAULT_TIMEOUT_SECS);
    let mut finished = false;
    let read = async {
        let mut plain = String::new();
        let mut any_stdout = false;
        while let Ok(Some(line)) = lines.next_line().await {
            any_stdout |= !line.trim().is_empty();
            if job.driver == DriverKind::Hermes {
                plain.push_str(&line);
                plain.push('\n');
                continue;
            }
            for event in parse_line(job.driver, &line) {
                finished |= matches!(event, Event::Done { .. } | Event::Error { .. });
                emit(event);
            }
        }
        let status = child.wait().await;
        let stderr_line = match (any_stdout, stderr_task) {
            // A background child of the agent can hold the pipe open: the wait is short.
            (false, Some(task)) => tokio::time::timeout(Duration::from_secs(2), task).await.ok().and_then(Result::ok).and_then(|t| stderr_error(&t)),
            _ => None,
        };
        if let Some(message) = stderr_line {
            emit(Event::Error { message });
        } else if job.driver == DriverKind::Hermes {
            let ok = status.is_ok_and(|s| s.success());
            for event in hermes_events(&plain) {
                emit(match event {
                    Event::Done { session, result, .. } => Event::Done { session, ok: ok && result.is_some(), result },
                    e => e,
                });
            }
        } else if !finished {
            let ok = status.is_ok_and(|s| s.success());
            emit(Event::Done {
                session: None,
                ok,
                result: None,
            });
        }
    };
    tokio::time::timeout(Duration::from_secs(u64::from(secs)), read)
        .await
        .map_err(|_| DriverError::Timeout(secs))
}

/// A job on a web seat: the page is asked (never raising the window) and its answer arrives as the
/// usual events. A bad job is rejected here; a failure on the page (limit, login, timeout) is an
/// `error` event, like any driver's.
async fn run_web(job: &Job, emit: impl FnMut(Event) + Send) -> Result<(), DriverError> {
    let seat = job.seat.as_deref().filter(|s| crate::web::valid_seat_id(s)).ok_or(DriverError::Invalid("web seat"))?;
    if job.prompt.trim().is_empty() {
        return Err(DriverError::Invalid("empty prompt"));
    }
    if job.prompt.len() > MAX_PROMPT_BYTES {
        return Err(DriverError::Invalid("prompt too large"));
    }
    if !job.extra_args.is_empty() {
        return Err(DriverError::Invalid("extra args are claude-only"));
    }
    validate_extras(job)?;
    let secs = job.timeout_secs.unwrap_or(DEFAULT_TIMEOUT_SECS);
    tokio::time::timeout(Duration::from_secs(u64::from(secs)), crate::web::run_seat(seat, &job.prompt, emit))
        .await
        .map_err(|_| DriverError::Timeout(secs))
}

/// Why a Claude run could not start at all: the person's own Claude is unavailable. Only these
/// cases let the chat fall back to a free route; every other failure stays an ordinary error.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Unavailable {
    /// No sign-in, an expired or revoked one, or an invalid key.
    NotSignedIn,
    /// The plan's usage (or spend) limit is reached; `resets_at` is the CLI's own wording, e.g. `9pm (Asia/Riyadh)`.
    UsageLimit { resets_at: Option<String> },
    /// The account has no usable subscription or billing (organization disabled, credit balance too low).
    NoSubscription,
    /// The account needs checking or may not use the agent (Antigravity's "Verify your account" / "not eligible").
    Restricted,
}

/// Longest message that can be one of the CLI's own availability lines (a long body is a real answer).
const UNAVAILABLE_MAX_CHARS: usize = 400;

/// Classifies the text of a failed Claude run. The wordings are the Claude Code CLI's own
/// (2.1.330 bundle): `You've hit your limit · resets 9pm (Asia/Riyadh)`, `usage limit reached`,
/// `Invalid API key · Please run /login`, `Not logged in`, `Session expired. Please run /login`,
/// `Credit balance is too low`, `organization has been disabled`. Anything else is `None`.
#[must_use]
pub fn classify_unavailable(text: &str) -> Option<Unavailable> {
    if text.chars().count() > UNAVAILABLE_MAX_CHARS {
        return None;
    }
    let low = text.to_ascii_lowercase();
    let has = |needles: &[&str]| needles.iter().any(|n| low.contains(n));
    if has(&[
        "you've hit your",
        "you've reached your",
        "usage limit reached",
        "out of usage credits",
        "out of extra usage",
        "spend limit reached",
    ]) {
        let resets_at = low.find("resets ").map(|i| {
            let rest = &text[i + "resets ".len()..];
            let end = rest.find(['·', '\n', '|']).unwrap_or(rest.len());
            rest[..end].trim().to_owned()
        });
        return Some(Unavailable::UsageLimit { resets_at: resets_at.filter(|r| !r.is_empty()) });
    }
    if has(&["credit balance is too low", "credit balance too low", "organization has been disabled", "requires a claude.ai subscription"]) {
        return Some(Unavailable::NoSubscription);
    }
    if has(&["verify your account", "not eligible"]) {
        return Some(Unavailable::Restricted);
    }
    if has(&[
        "please run /login",
        "not logged in",
        "no access token found",
        "invalid api key",
        "oauth token revoked",
        "login expired",
        "run claude auth login",
    ]) {
        return Some(Unavailable::NotSignedIn);
    }
    None
}

/// Whether a finished Claude run failed because Claude is unavailable: its closing `Done { ok: false }`
/// result or its `Error` message classifies. A successful run, or any other failure, is `None`.
#[must_use]
pub fn classify_failure(events: &[Event]) -> Option<Unavailable> {
    match events.iter().rev().find(|e| matches!(e, Event::Done { .. } | Event::Error { .. }))? {
        Event::Done { ok: false, result: Some(r), .. } => classify_unavailable(r),
        Event::Error { message } => classify_unavailable(message),
        _ => None,
    }
}

/// One model a driver can run: the id its CLI takes after `--model` / `-m`, and a name to show.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "driver/types.ts")]
pub struct ModelRow {
    pub id: String,
    pub name: String,
}

/// The models a driver offers (`driver_models`). `free_text`: the list is not the whole story (an agent
/// with its own providers, or one whose list could not be read), so the person may type a model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "driver/types.ts")]
pub struct DriverModels {
    pub kind: DriverKind,
    pub models: Vec<ModelRow>,
    pub free_text: bool,
    /// The effort levels the driver takes after `--effort`; empty when it has none.
    pub efforts: Vec<String>,
}

/// Claude's effort levels (`--effort`); Antigravity takes the same words.
const EFFORTS: [&str; 5] = ["low", "medium", "high", "xhigh", "max"];
/// How long a read model list stands, and how long one CLI may take to print it.
const MODELS_TTL: Duration = Duration::from_hours(1);
const MODELS_TIMEOUT: Duration = Duration::from_secs(15);

fn rows(list: impl IntoIterator<Item = (String, String)>) -> Vec<ModelRow> {
    let mut out: Vec<ModelRow> = Vec::new();
    for (id, name) in list {
        let id = id.trim().to_owned();
        if valid_model_id(&id) && !name.to_ascii_lowercase().contains("fable") && !out.iter().any(|r| r.id == id) {
            let name = if name.trim().is_empty() { id.clone() } else { name.trim().to_owned() };
            out.push(ModelRow { id, name });
        }
    }
    out
}

/// Codex's `~/.codex/models_cache.json`: the models it lists (`visibility` other than `hide`), and the
/// effort levels those support, in the order they first appear. Unreadable JSON gives nothing.
#[must_use]
pub fn parse_codex_models(json: &str) -> (Vec<ModelRow>, Vec<String>) {
    let Ok(v) = serde_json::from_str::<Value>(json) else {
        return (Vec::new(), Vec::new());
    };
    let shown: Vec<&Value> = v["models"].as_array().into_iter().flatten().filter(|m| m["visibility"].as_str() != Some("hide")).collect();
    let models = rows(shown.iter().filter_map(|m| {
        let id = m["slug"].as_str()?;
        Some((id.to_owned(), m["display_name"].as_str().unwrap_or(id).to_owned()))
    }));
    let mut efforts: Vec<String> = Vec::new();
    for m in shown.iter().filter(|m| m["slug"].as_str().is_some_and(|s| models.iter().any(|r| r.id == s))) {
        for level in m["supported_reasoning_levels"].as_array().into_iter().flatten().filter_map(|l| l["effort"].as_str()) {
            if valid_effort(level) && !efforts.iter().any(|e| e == level) {
                efforts.push(level.to_owned());
            }
        }
    }
    (models, efforts)
}

/// `agy models`: tab-separated `id<TAB>name` lines after a progress line ("Fetching available models...").
/// A line without a tab is not a model.
#[must_use]
pub fn parse_agy_models(out: &str) -> Vec<ModelRow> {
    rows(out.lines().filter_map(|l| l.split_once('\t')).map(|(id, name)| (id.to_owned(), name.to_owned())))
}

/// `opencode models`: one `provider/model` id per line.
#[must_use]
pub fn parse_opencode_models(out: &str) -> Vec<ModelRow> {
    rows(out.lines().map(|l| (l.trim().to_owned(), String::new())))
}

/// Remembers a read model list for [`MODELS_TTL`]. Only a list that was read is kept: a failure is retried.
#[derive(Default)]
struct ModelCache(HashMap<&'static str, (Instant, DriverModels)>);

impl ModelCache {
    fn get(&self, kind: DriverKind, now: Instant) -> Option<DriverModels> {
        self.0.get(kind.binary()).filter(|(at, _)| now.saturating_duration_since(*at) < MODELS_TTL).map(|(_, m)| m.clone())
    }

    fn put(&mut self, kind: DriverKind, now: Instant, models: DriverModels) {
        self.0.insert(kind.binary(), (now, models));
    }
}

static MODEL_CACHE: LazyLock<Mutex<ModelCache>> = LazyLock::new(Mutex::default);

/// The model list a driver prints for itself (`agy models`, `opencode models`), read the way a run
/// is spawned: no parent-session markers, the installers' dirs on PATH, stdin closed, 15 seconds at most.
async fn list_output(kind: DriverKind) -> Option<String> {
    let dirs = search_dirs();
    let bin = find_driver(kind, &dirs)?;
    let (program, lead) = command_for_in(&bin, &dirs);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    for key in own_session_markers() {
        cmd.env_remove(key);
    }
    cmd.env("PATH", run_path(&dirs)).args(&lead).arg("models").stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    if let Some(home) = dirs::home_dir() {
        cmd.current_dir(home);
    }
    let out = tokio::time::timeout(MODELS_TIMEOUT, cmd.output()).await.ok()?.ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

/// Reads the models of `kind`; `None` when they could not be read.
async fn read_models(kind: DriverKind) -> Option<DriverModels> {
    let efforts_of = |list: &[&str]| list.iter().map(|e| (*e).to_owned()).collect::<Vec<_>>();
    match kind {
        DriverKind::Claude => Some(DriverModels {
            kind,
            models: rows([("opus", "Opus"), ("sonnet", "Sonnet"), ("haiku", "Haiku")].map(|(i, n)| (i.to_owned(), n.to_owned()))),
            free_text: false,
            efforts: efforts_of(&EFFORTS),
        }),
        DriverKind::Codex => {
            let home = std::env::var_os("CODEX_HOME").filter(|h| !h.is_empty()).map(PathBuf::from).or_else(|| dirs::home_dir().map(|h| h.join(".codex")))?;
            let json = tokio::fs::read_to_string(home.join("models_cache.json")).await.ok()?;
            let (models, efforts) = parse_codex_models(&json);
            (!models.is_empty()).then_some(DriverModels { kind, models, free_text: false, efforts })
        }
        DriverKind::Agy => {
            let models = parse_agy_models(&list_output(kind).await?);
            (!models.is_empty()).then_some(DriverModels { kind, models, free_text: false, efforts: efforts_of(&EFFORTS) })
        }
        DriverKind::Opencode => {
            let models = parse_opencode_models(&list_output(kind).await?);
            (!models.is_empty()).then_some(DriverModels { kind, models, free_text: true, efforts: Vec::new() })
        }
        // Hermes has no list: the person types a model (`-m provider/model`).
        DriverKind::Hermes => Some(DriverModels { kind, models: Vec::new(), free_text: true, efforts: Vec::new() }),
        DriverKind::Free | DriverKind::Web => Some(DriverModels { kind, models: Vec::new(), free_text: false, efforts: Vec::new() }),
    }
}

/// `driver_models` — what `kind` can run, for the model picker. Cached for an hour; a list that cannot be
/// read is empty and free text (nothing is cached, so the next ask tries again).
#[tauri::command]
async fn driver_models(kind: DriverKind) -> DriverModels {
    let hit = MODEL_CACHE.lock().unwrap_or_else(PoisonError::into_inner).get(kind, Instant::now());
    if let Some(models) = hit {
        return models;
    }
    match read_models(kind).await {
        Some(models) => {
            MODEL_CACHE.lock().unwrap_or_else(PoisonError::into_inner).put(kind, Instant::now(), models.clone());
            models
        }
        None => DriverModels { kind, models: Vec::new(), free_text: true, efforts: Vec::new() },
    }
}

/// `drivers` — which agent CLIs this machine has.
#[tauri::command(async)]
fn drivers() -> Vec<DriverStatus> {
    detect()
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("driver")
        .invoke_handler(tauri::generate_handler![drivers, driver_models])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
