//! readiness — what the Fix button does, by the step's `fix.kind`. `auto` is the runner's job
//! (see `run.rs`); the other three are small and live here: Terminal (the app's own tab), the opener, a message.

use std::{path::Path, process::Stdio};

use tokio::process::Command;

use super::model::{Catalog, Fix, FixKind, FixOutcome, ReadinessError, Step, UninstallKind};

/// What a fix needs done, decided without doing it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Action {
    /// `provision.mjs --complete --only <id>`.
    Provision(String),
    /// Run this in the app's own Terminal tab (already prefixed with the cd into kun).
    Terminal(String),
    Link(String),
    /// A message to the owner.
    Request(String),
}

/// What `readiness_ack` serialises: step id to the ISO time the person confirmed it.
type Acks = std::collections::BTreeMap<String, String>;

/// Where confirmations live, under the machine folder.
pub(super) fn acks_path(dir: &Path) -> std::path::PathBuf {
    dir.join("acks.json")
}

/// Serialises writers of `acks.json` inside this process.
static ACK_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// Records that the person confirmed read-and-confirm step `id` in `<dir>/acks.json`. Idempotent:
/// a second call only refreshes the time. The step must be in the catalog with `fix.kind` ack.
///
/// # Errors
/// On an unsafe id, an id that is not an ack step of the catalog, or when the file cannot be written.
pub(super) fn ack(
    dir: &Path,
    catalog: &super::model::Catalog,
    id: &str,
    now: u64,
) -> Result<(), ReadinessError> {
    if !super::catalog::valid_id(id) {
        return Err(ReadinessError::BadId(id.to_owned()));
    }
    let step = catalog
        .steps
        .iter()
        .find(|s| s.id == id)
        .ok_or_else(|| ReadinessError::UnknownStep(id.to_owned()))?;
    if step.fix.as_ref().is_none_or(|f| f.kind != FixKind::Ack) {
        return Err(ReadinessError::NotAck(id.to_owned()));
    }
    let _lock = ACK_LOCK.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let path = acks_path(dir);
    // A missing or damaged file starts over: the person's next confirmation rewrites it.
    let mut acks: Acks = std::fs::read(&path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default();
    acks.insert(id.to_owned(), super::catalog::iso(now));
    let io = |e: std::io::Error| ReadinessError::Other(format!("could not save the confirmation: {e}"));
    std::fs::create_dir_all(dir).map_err(io)?;
    let text = serde_json::to_string_pretty(&acks).map_err(|e| ReadinessError::Other(e.to_string()))?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, text).map_err(io)?;
    std::fs::rename(&tmp, &path).map_err(io)
}

/// Single-quotes text for a POSIX shell.
pub(super) fn shell_quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', "'\\''"))
}

/// Which shell reads a terminal line. Everywhere but Windows it is a POSIX shell. On Windows the
/// Terminal tab is Git Bash when installed, else Windows `PowerShell` (no `&&`, no `printf`): the Windows
/// line uses only what both read the same way.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum LineShell {
    Posix,
    Windows,
}

impl LineShell {
    /// The form for the computer the app runs on.
    pub(super) const fn host() -> Self {
        if cfg!(windows) {
            Self::Windows
        } else {
            Self::Posix
        }
    }
}

/// Whether a command still has a `<PLACEHOLDER>` the person must fill in.
pub(super) fn has_placeholder(cmd: &str) -> bool {
    cmd.find('<')
        .is_some_and(|i| cmd[i..].find('>').is_some_and(|j| j > 1))
}

/// The line Terminal runs for a `terminal` fix: from the kun folder, or, when the command has a
/// placeholder only the person can fill, a note showing what to run and why.
pub(super) fn terminal_line(shell: LineShell, kun: &Path, fix: &Fix) -> Result<String, ReadinessError> {
    command_line(
        shell,
        kun,
        fix.cmd.as_deref(),
        fix.message.as_deref(),
        ["the fix has no command", "the fix command has control characters"],
    )
}

/// The line Terminal runs for an uninstall handoff: the catalog's command from the kun folder.
/// Only a `terminal` or keystone uninstall may be handed over; an `auto` one is the runner's.
///
/// # Errors
/// When the step has no uninstall, it is plain `auto`, or its command is empty or has control
/// characters.
pub(super) fn uninstall_line(shell: LineShell, kun: &Path, step: &Step) -> Result<String, ReadinessError> {
    let un = step
        .uninstall
        .as_ref()
        .filter(|u| u.kind == UninstallKind::Terminal || u.keystone)
        .ok_or_else(|| ReadinessError::NoUninstall(step.id.clone()))?;
    command_line(
        shell,
        kun,
        Some(&un.cmd),
        None,
        [
            "the uninstall has no command",
            "the uninstall command has control characters",
        ],
    )
}

fn command_line(
    shell: LineShell,
    kun: &Path,
    cmd: Option<&str>,
    message: Option<&str>,
    errors: [&'static str; 2],
) -> Result<String, ReadinessError> {
    let cmd = cmd.map(str::trim).filter(|c| !c.is_empty());
    let cmd = cmd.ok_or(ReadinessError::Invalid(errors[0]))?;
    if cmd.chars().any(char::is_control) {
        return Err(ReadinessError::Invalid(errors[1]));
    }
    let folder = kun.display().to_string();
    let note = message.unwrap_or("Fill in the value, then run:");
    Ok(match (shell, has_placeholder(cmd)) {
        (LineShell::Posix, true) => format!(
            "cd {} && printf '%s\\n' {} {}",
            shell_quote(&folder),
            shell_quote(note),
            shell_quote(cmd)
        ),
        (LineShell::Posix, false) => format!("cd {} && {cmd}", shell_quote(&folder)),
        // `cd`, `echo`, `;` and a single-quoted string mean the same in Windows PowerShell and in Git Bash.
        (LineShell::Windows, true) => format!(
            "cd {}; echo {}; echo {}",
            crate::terminal::ps_quote(&folder),
            crate::terminal::ps_quote(note),
            crate::terminal::ps_quote(cmd)
        ),
        (LineShell::Windows, false) => format!("cd {}; {cmd}", crate::terminal::ps_quote(&folder)),
    })
}

/// A page the person may open: http(s) only, no spaces or control characters.
pub(super) fn valid_url(url: &str) -> bool {
    (url.starts_with("https://") || url.starts_with("http://"))
        && !url.chars().any(|c| c.is_control() || c.is_whitespace())
        && url.len() <= 2048
}

/// Decides what a step's fix does.
///
/// # Errors
/// When the step has no fix, or the fix lacks what its kind needs.
pub(super) fn plan(shell: LineShell, step: &Step, kun: &Path) -> Result<Action, ReadinessError> {
    let fix = step
        .fix
        .as_ref()
        .ok_or_else(|| ReadinessError::NoFix(step.id.clone()))?;
    match fix.kind {
        FixKind::Auto => Ok(Action::Provision(step.id.clone())),
        FixKind::Terminal => terminal_line(shell, kun, fix).map(Action::Terminal),
        FixKind::Link => match fix.url.as_deref() {
            Some(u) if valid_url(u) => Ok(Action::Link(u.to_owned())),
            _ => Err(ReadinessError::Invalid("the fix has no https link")),
        },
        FixKind::Ack => Err(ReadinessError::Invalid(
            "a read-and-confirm step is confirmed by the person, not run",
        )),
        FixKind::Request => {
            let text = fix
                .message
                .as_deref()
                .map(str::trim)
                .filter(|m| !m.is_empty())
                .ok_or(ReadinessError::Invalid("the fix has no message"))?;
            Ok(Action::Request(format!("[readiness {}] {text}", step.id)))
        }
    }
}

/// The keystone installer on macOS and Linux: it puts kun, node, git, gh and claude on a fresh computer.
// KUN_NO_APP=1: run from inside the app, so the installer stays in the terminal; without it an app-first
// one-liner would only open this app again.
const BOOTSTRAP_UNIX: &str = "curl -fsSL https://kun.databayt.org/install | KUN_NO_APP=1 bash";
/// The same installer for Windows. It runs in the app's own Terminal tab, which on Windows is Git Bash
/// when installed and `PowerShell` otherwise, so the script is one single-quoted argument that both read
/// the same way (in bash `''1''` joins to `1`, in `PowerShell` it is a quoted `1`: the variable is `1` either way).
const BOOTSTRAP_WINDOWS: &str = "powershell -NoProfile -ExecutionPolicy Bypass -Command '$env:KUN_NO_APP=''1''; iwr -useb https://kun.databayt.org/install.ps1 | iex'";

/// The one-liner that sets a fresh computer up, for Windows or not. Pure, so it tests without a spawn.
pub(super) const fn bootstrap_line(windows: bool) -> &'static str {
    if windows { BOOTSTRAP_WINDOWS } else { BOOTSTRAP_UNIX }
}

/// What `readiness_bootstrap` answers: the installer line, for the app's own Terminal tab.
pub(super) fn bootstrap() -> FixOutcome {
    terminal_outcome(FixKind::Terminal, None, bootstrap_line(cfg!(windows)))
}

/// What `readiness_fix` answers for a terminal fix. Every terminal line runs in the app's own
/// Terminal tab, never in a window of another app, so the outcome always carries the line: it is the
/// page's cue to ask `terminal_run_fix` to run it (the page names the step, Rust looks the line up).
/// `message` is the step's own note, what the command is for.
pub(super) fn terminal_outcome(kind: FixKind, message: Option<String>, line: &str) -> FixOutcome {
    FixOutcome {
        kind,
        ok: true,
        message: message.map(|m| m.trim().to_owned()).filter(|m| !m.is_empty()),
        command: Some(line.to_owned()),
    }
}

/// The line for the app's Terminal tab, rebuilt from what the page names, never from command text.
/// `kind` is `fix` (the step's terminal fix), `uninstall` (its uninstall handoff) or `bootstrap` (the
/// keystone installer). `catalog` is only read for the first two.
///
/// # Errors
/// On an unknown kind, an unsafe or unknown id, or a step without that terminal line.
pub(super) fn resolve_line(
    shell: LineShell,
    kun: &Path,
    catalog: Option<&Catalog>,
    kind: &str,
    id: Option<&str>,
) -> Result<String, ReadinessError> {
    if kind == "bootstrap" {
        return Ok(bootstrap_line(shell == LineShell::Windows).to_owned());
    }
    if !matches!(kind, "fix" | "uninstall") {
        return Err(ReadinessError::Invalid("not a terminal fix kind"));
    }
    let id = id.ok_or(ReadinessError::Invalid("a step id is needed"))?;
    if !super::catalog::valid_id(id) {
        return Err(ReadinessError::BadId(id.to_owned()));
    }
    let step = catalog
        .ok_or(ReadinessError::Invalid("the catalog is not loaded"))?
        .steps
        .iter()
        .find(|s| s.id == id)
        .ok_or_else(|| ReadinessError::UnknownStep(id.to_owned()))?;
    if kind == "uninstall" {
        return uninstall_line(shell, kun, step);
    }
    match plan(shell, step, kun)? {
        Action::Terminal(line) => Ok(line),
        _ => Err(ReadinessError::Invalid("the step has no terminal fix")),
    }
}

/// Opens a page with the system opener.
///
/// # Errors
/// On a URL that is not http(s), or when the opener fails.
pub(super) async fn open_link(url: &str) -> Result<(), ReadinessError> {
    if !valid_url(url) {
        return Err(ReadinessError::Invalid("not an http(s) link"));
    }
    open_any(url).await
}

/// Hands `target` to the system opener with no check of its own: the caller has already decided it is safe
/// (an https page, or one of the concierge's allow-listed settings addresses).
pub(super) async fn open_any(target: &str) -> Result<(), ReadinessError> {
    let url = target;
    let mut cmd = if cfg!(target_os = "macos") {
        crate::quiet::hidden(Command::new("/usr/bin/open"))
    } else if cfg!(windows) {
        let mut c = crate::quiet::hidden(Command::new("rundll32"));
        c.arg("url.dll,FileProtocolHandler");
        c
    } else {
        crate::quiet::hidden(Command::new("xdg-open"))
    };
    let status = cmd
        .arg(url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .status()
        .await
        .map_err(|e| ReadinessError::Spawn("opener", e.to_string()))?;
    if status.success() {
        Ok(())
    } else {
        Err(ReadinessError::Other("the opener failed".into()))
    }
}
