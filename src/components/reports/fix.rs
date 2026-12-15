//! Starts kun's fix script for a taken report, on a computer that can run it. The script has its own lock and picks the report
//! itself, so nothing about the report is passed to it. It runs detached (its own process group, no kill on drop, no wait) so it
//! outlives the headless tick that began it. A computer that cannot fix still judges: [`can_fix`] says what is missing.

use std::{
    path::{Path, PathBuf},
    process::Stdio,
};

use tokio::process::Command;

use super::config::{Config, kun_script, valid_name};

/// `~/kun/scripts/reports/fix.mjs`, when it exists.
#[must_use]
pub fn script() -> Option<PathBuf> {
    kun_script("scripts/reports/fix.mjs").filter(|p| p.is_file())
}

/// The argv of the run: the script, then `next`.
#[must_use]
pub fn argv(script: &Path) -> Vec<String> {
    vec![script.to_string_lossy().into_owned(), "next".to_owned()]
}

/// What this computer has of what a fix needs.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[allow(clippy::struct_excessive_bools)] // four independent facts
pub struct Facts {
    pub macos: bool,
    pub sandbox: bool,
    pub script: bool,
    /// A fix repo is cloned with its `node_modules`.
    pub modules: bool,
}

/// The first thing a computer lacks to make fixes. Its word is what the board's one muted line names.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Missing {
    Macos,
    Sandbox,
    Script,
    Modules,
}

impl Missing {
    /// The word the board shows (`macos`, `sandbox`, `script`, `modules`): the screen turns it into text.
    #[must_use]
    pub const fn code(self) -> &'static str {
        match self {
            Self::Macos => "macos",
            Self::Sandbox => "sandbox",
            Self::Script => "script",
            Self::Modules => "modules",
        }
    }
}

/// Whether a computer can make fixes: macOS, the sandbox, kun's fix script and a fix repo with its dependencies. The answer is the
/// first thing missing.
///
/// # Errors
/// What is missing.
pub const fn can_fix(f: &Facts) -> Result<(), Missing> {
    if !f.macos {
        Err(Missing::Macos)
    } else if !f.sandbox {
        Err(Missing::Sandbox)
    } else if !f.script {
        Err(Missing::Script)
    } else if !f.modules {
        Err(Missing::Modules)
    } else {
        Ok(())
    }
}

/// Whether one of the fix repos is cloned under `home` with its `node_modules`.
#[must_use]
pub fn has_modules(home: &Path, fix_repos: &[String]) -> bool {
    fix_repos.iter().any(|r| valid_name(r) && home.join(r).join("node_modules").is_dir())
}

/// The facts of this computer.
#[must_use]
pub fn facts_here(cfg: &Config) -> Facts {
    Facts {
        macos: cfg!(target_os = "macos"),
        sandbox: Path::new("/usr/bin/sandbox-exec").is_file(),
        script: script().is_some(),
        modules: super::config::home().is_some_and(|h| has_modules(&h, &cfg.fix_repos)),
    }
}

/// Who runs the fix and how it reaches the service: the login for `KUN_MACHINE_LOGIN`, and on a computer that uses the proxy its
/// address and the machine token. They go in the environment, never in the arguments.
// No `Debug`: it holds the machine token.
#[derive(Clone, Default)]
pub struct Fixer {
    pub login: String,
    pub proxy: Option<(String, String)>,
    /// A fix run may start from here (this computer can fix).
    pub able: bool,
}

impl Fixer {
    /// One that never starts a run (tests, and a computer that cannot fix).
    #[must_use]
    pub fn none() -> Self {
        Self::default()
    }

    /// The fixer of this computer: able when [`can_fix`] says so.
    #[must_use]
    pub fn here(cfg: &Config, login: &str, proxy: Option<(String, String)>) -> Self {
        Self { login: login.to_owned(), proxy, able: can_fix(&facts_here(cfg)).is_ok() }
    }

    /// The environment the script gets, besides `PATH`.
    #[must_use]
    pub fn env(&self) -> Vec<(&'static str, String)> {
        let mut e = Vec::new();
        if !self.login.is_empty() {
            e.push(("KUN_MACHINE_LOGIN", self.login.clone()));
        }
        if let Some((base, token)) = &self.proxy {
            e.push(("KUN_REPORTS_BASE", base.clone()));
            e.push(("KUN_REPORTS_TOKEN", token.clone()));
        }
        e
    }
}

/// What the script says goes to `~/.claude/logs/reports-fix-app.log` (started over once it passes 1 MB), so a run that did nothing can
/// be read afterwards. A log that cannot be opened is no reason not to fix.
fn log_to() -> Stdio {
    let Some(dir) = super::config::home().map(|h| h.join(".claude/logs")) else { return Stdio::null() };
    let path = dir.join("reports-fix-app.log");
    let big = std::fs::metadata(&path).is_ok_and(|m| m.len() > 1024 * 1024);
    if std::fs::create_dir_all(&dir).is_err() || (big && std::fs::remove_file(&path).is_err()) {
        return Stdio::null();
    }
    std::fs::OpenOptions::new().create(true).append(true).open(path).map_or_else(|_| Stdio::null(), Stdio::from)
}

/// Starts `node fix.mjs next` and returns at once. A computer that cannot fix, a missing node or a failed start is not an error: the
/// report is taken, and a computer that can fix (or a person) starts the fix.
pub fn start_fix(fixer: &Fixer) {
    if !fixer.able {
        return;
    }
    let Some(script) = script() else { return };
    let dirs = crate::driver::search_dirs();
    let Some(node) = crate::driver::find_binary("node", &dirs) else { return };
    let mut cmd = crate::quiet::hidden(Command::new(node));
    cmd.env("PATH", crate::driver::run_path(&dirs)).args(argv(&script)).stdin(Stdio::null()).stdout(log_to()).stderr(log_to()).kill_on_drop(false);
    for (k, v) in fixer.env() {
        cmd.env(k, v);
    }
    if let Some(root) = kun_script("").filter(|r| r.is_dir()) {
        cmd.current_dir(root);
    }
    #[cfg(unix)]
    cmd.process_group(0);
    #[cfg(windows)]
    {
        // DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW
        cmd.creation_flags(0x0000_0008 | 0x0000_0200 | 0x0800_0000);
    }
    if let Ok(mut child) = cmd.spawn() {
        // Reaps it in the app; in a headless run the process ends first and the script carries on alone.
        tokio::spawn(async move {
            let _ = child.wait().await;
        });
    }
}
