//! readiness — what the Fix button does, by the step's `fix.kind`. `auto` is the runner's job
//! (see `run.rs`); the other three are small and live here: Terminal, the opener, a message.

use std::{
    path::Path,
    process::Stdio,
    sync::{LazyLock, Mutex, PoisonError},
    time::{Duration, Instant},
};

use tokio::process::Command;
#[cfg(windows)]
use std::os::windows::process::CommandExt as _;

use super::model::{Fix, FixKind, FixOutcome, ReadinessError, Step, UninstallKind};

/// What a fix needs done, decided without doing it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Action {
    /// `provision.mjs --complete --only <id>`.
    Provision(String),
    /// Open Terminal and run this (already prefixed with the cd into kun).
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

/// Escapes text for an `AppleScript` string literal.
pub(super) fn applescript_escape(text: &str) -> String {
    text.replace('\\', "\\\\").replace('"', "\\\"")
}

/// Single-quotes text for a POSIX shell.
pub(super) fn shell_quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', "'\\''"))
}

/// Which shell reads a terminal line. Everywhere but Windows it is a POSIX shell. On Windows the
/// window a fix opens is Windows `PowerShell`, which has no `&&` and no `printf`, and the app's own
/// Terminal tab may be Git Bash: the Windows line uses only what both read the same way.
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

/// The `osascript` arguments that open a Terminal window running `line`.
pub(super) fn osascript_args(line: &str) -> Vec<String> {
    vec![
        "-e".into(),
        format!(
            "tell application \"Terminal\" to do script \"{}\"",
            applescript_escape(line)
        ),
        "-e".into(),
        "tell application \"Terminal\" to activate".into(),
    ]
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

/// A new PowerShell console window running `line`; it stays open.
#[cfg(windows)]
fn open_console(line: &str) -> Result<(), ReadinessError> {
    const CREATE_NEW_CONSOLE: u32 = 0x0000_0010;
    std::process::Command::new("powershell.exe")
        .args(["-NoLogo", "-NoExit", "-Command", line])
        .creation_flags(CREATE_NEW_CONSOLE)
        .stdin(Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|e| ReadinessError::Spawn("powershell", e.to_string()))
}

#[cfg(not(windows))]
fn open_console(_line: &str) -> Result<(), ReadinessError> {
    Err(ReadinessError::Unsupported("no console on this platform"))
}

/// The keystone installer on macOS and Linux: it puts kun, node, git, gh and claude on a fresh computer.
// KUN_NO_APP=1: run from inside the app, so the installer stays in the terminal; without it an app-first
// one-liner would only open this app again.
const BOOTSTRAP_UNIX: &str = "curl -fsSL https://kun.databayt.org/install | KUN_NO_APP=1 bash";
/// The same installer for Windows (run in `PowerShell`).
const BOOTSTRAP_WINDOWS: &str = "powershell -NoProfile -ExecutionPolicy Bypass -Command \"$env:KUN_NO_APP='1'; iwr -useb https://kun.databayt.org/install.ps1 | iex\"";

/// The one-liner that sets a fresh computer up, for Windows or not. Pure, so it tests without a spawn.
pub(super) const fn bootstrap_line(windows: bool) -> &'static str {
    if windows { BOOTSTRAP_WINDOWS } else { BOOTSTRAP_UNIX }
}

/// What `readiness_bootstrap` answers: the installer opened in a terminal, or the line for the Terminal tab.
pub(super) async fn bootstrap() -> Result<FixOutcome, ReadinessError> {
    let line = bootstrap_line(cfg!(windows));
    let opened = open_terminal(line).await?;
    Ok(terminal_outcome(FixKind::Terminal, None, line, opened))
}

/// Where a terminal fix ended up.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Opened {
    /// A terminal window now runs the line.
    Window,
    /// No window could be opened (no `osascript` here, no emulator, no console): the app's own
    /// Terminal tab is where the person runs it, with the line shown.
    TerminalTab,
}

/// What `readiness_fix` answers for a terminal fix, by where the line ended up.
pub(super) fn terminal_outcome(kind: FixKind, message: Option<String>, line: &str, opened: Opened) -> FixOutcome {
    match opened {
        Opened::Window => FixOutcome { kind, ok: true, message, command: None },
        Opened::TerminalTab => FixOutcome {
            kind,
            ok: true,
            message: Some(terminal_tab_message(message.as_deref(), line)),
            command: Some(line.to_owned()),
        },
    }
}

/// The words shown when the person has to run `line` in the app's Terminal tab. The step's own note
/// (what the command is for) comes first, so every screen that prints `message` says it all.
pub(super) fn terminal_tab_message(note: Option<&str>, line: &str) -> String {
    let run = format!("Open the Terminal tab and run: {line}");
    match note.map(str::trim).filter(|n| !n.is_empty()) {
        Some(n) => format!("{n} {run}"),
        None => run,
    }
}

/// The most windows this process may open inside [`OPEN_WINDOW`]. Past it a line goes to the app's
/// own Terminal tab instead: the command is still shown to be run by hand, so nothing is lost — and no
/// sequence of clicks, retries or events can flood the desktop with windows.
pub(super) const MAX_OPENED: usize = 3;
/// How far back those windows, and a repeat of the same line, are remembered for.
pub(super) const OPEN_WINDOW: Duration = Duration::from_secs(600);

/// What a request to open a terminal does, decided before anything is spawned.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum OpenDecision {
    /// Open a window running the line.
    Open,
    /// A window this process opened already runs that line: open no second one.
    Reuse,
    /// Too many windows in a row: the line goes to the Terminal tab instead.
    Tab,
}

/// The windows this process opened: when, and which line. One instance behind one lock, so no two
/// callers can slip past the cap together.
#[derive(Debug, Default, PartialEq, Eq)]
pub(super) struct OpenLog {
    opens: Vec<(Instant, String)>,
}

impl OpenLog {
    /// Decides for `line` and records the window it is about to open. Pure: `now` is the clock.
    pub(super) fn decide(&mut self, line: &str, now: Instant) -> OpenDecision {
        self.opens
            .retain(|(at, _)| now.saturating_duration_since(*at) < OPEN_WINDOW);
        if self.opens.iter().any(|(_, l)| l == line) {
            return OpenDecision::Reuse;
        }
        if self.opens.len() >= MAX_OPENED {
            return OpenDecision::Tab;
        }
        self.opens.push((now, line.to_owned()));
        OpenDecision::Open
    }

    /// Forgets the last recorded window: it never opened.
    pub(super) fn undo(&mut self) {
        self.opens.pop();
    }
}

/// The one lock every terminal open takes.
static OPEN_LOG: LazyLock<Mutex<OpenLog>> = LazyLock::new(|| Mutex::new(OpenLog::default()));

/// [`OpenLog::decide`] against the real clock, through [`OPEN_LOG`].
fn decide(line: &str) -> OpenDecision {
    OPEN_LOG
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .decide(line, Instant::now())
}

/// [`OpenLog::undo`] through [`OPEN_LOG`].
fn undo_open() {
    OPEN_LOG.lock().unwrap_or_else(PoisonError::into_inner).undo();
}

/// Opens a terminal running `line`: Terminal.app through `osascript` on macOS (exactly as before), a
/// new `PowerShell` console on Windows, the first terminal emulator on Linux. Where none of those can
/// be opened it does not fail: it says the app's Terminal tab is the place ([`Opened::TerminalTab`]).
///
/// Every path takes [`OPEN_LOG`] first, so no sequence of clicks, retries or events can flood the
/// desktop with windows: a line a window of ours already runs is reused, and past [`MAX_OPENED`]
/// windows in [`OPEN_WINDOW`] the line goes to the Terminal tab instead.
///
/// # Errors
/// On macOS, when `osascript` fails to start or reports an error.
pub(super) async fn open_terminal(line: &str) -> Result<Opened, ReadinessError> {
    match decide(line) {
        OpenDecision::Reuse => return Ok(Opened::Window),
        OpenDecision::Tab => return Ok(Opened::TerminalTab),
        OpenDecision::Open => {}
    }
    match open_window(line).await {
        Ok(Opened::Window) => Ok(Opened::Window),
        // Nothing opened — give the slot back, so a later, different line still gets a window.
        opened => {
            undo_open();
            opened
        }
    }
}

/// The window itself, without the guard: the platform branches below, in order.
///
/// # Errors
/// On macOS, when `osascript` fails to start or reports an error.
async fn open_window(line: &str) -> Result<Opened, ReadinessError> {
    if cfg!(windows) {
        return Ok(open_console(line).map_or(Opened::TerminalTab, |()| Opened::Window));
    }
    if cfg!(target_os = "linux") {
        return Ok(open_linux_terminal(line).map_or(Opened::TerminalTab, |()| Opened::Window));
    }
    if !cfg!(target_os = "macos") {
        return Ok(Opened::TerminalTab);
    }
    let out = crate::quiet::hidden(Command::new("/usr/bin/osascript"))
        .args(osascript_args(line))
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .output()
        .await
        .map_err(|e| ReadinessError::Spawn("osascript", e.to_string()))?;
    if out.status.success() {
        Ok(Opened::Window)
    } else {
        Err(ReadinessError::Other(
            String::from_utf8_lossy(&out.stderr)
                .trim()
                .chars()
                .take(300)
                .collect(),
        ))
    }
}

/// Linux: the first terminal emulator found runs `line` in a login bash and stays open after it.
fn open_linux_terminal(line: &str) -> Result<(), ReadinessError> {
    let script = format!("{line}; echo; exec bash");
    // (program, args before the command): the Debian alternative first, then the common desktops.
    let candidates: [(&str, &[&str]); 5] = [
        ("x-terminal-emulator", &["-e"]),
        ("gnome-terminal", &["--"]),
        ("konsole", &["-e"]),
        ("xfce4-terminal", &["-x"]),
        ("xterm", &["-e"]),
    ];
    for (program, pre) in candidates {
        let spawned = crate::quiet::hidden(std::process::Command::new(program))
            .args(pre)
            .args(["bash", "-lc", &script])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        if spawned.is_ok() {
            return Ok(());
        }
    }
    Err(ReadinessError::Unsupported(
        "No terminal emulator found; run the command in your own terminal",
    ))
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
