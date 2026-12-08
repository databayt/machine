use std::path::{Path, PathBuf};

use super::{
    config::{SCRIPTS_BASE, TASKS_BASE, TASK_FILES},
    types::Pick,
    validation::valid_user,
};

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
pub(super) fn nonce() -> String {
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
