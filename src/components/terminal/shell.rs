use std::path::{Path, PathBuf};

use super::config::{BASH, ZSH};

/// `'…'` with embedded quotes closed, escaped and reopened: safe as one zsh word.
pub(crate) fn shell_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', r"'\''"))
}

/// The shell a terminal session (and the other script spawns) runs in. Resolved once by the caller
/// so [`plan`] stays pure and every shape can be tested on any host.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Shell {
    /// `/bin/zsh -l -i`: macOS and Linux.
    Zsh,
    /// `/bin/bash -l -i`: a Linux computer without zsh.
    Bash,
    /// Git for Windows' `bash.exe`, as a forward-slash path.
    GitBash(String),
    /// `powershell.exe -NoLogo`: Windows without Git.
    Ps,
}

/// `'…'` for `PowerShell`: a quote (straight or typographic, which `PowerShell` also reads as one) doubles.
pub(crate) fn ps_quote(s: &str) -> String {
    let mut out = String::from("'");
    for c in s.chars() {
        out.push(c);
        if matches!(c, '\'' | '\u{2018}' | '\u{2019}' | '\u{201A}' | '\u{201B}') {
            out.push(c);
        }
    }
    out.push('\'');
    out
}

/// The Git for Windows install roots that exist, from `%ProgramFiles%`, `%ProgramW6432%` and
/// `%LOCALAPPDATA%\Programs`, in that order.
pub(crate) fn git_roots(program_files: Option<PathBuf>, program_w6432: Option<PathBuf>, local_app_data: Option<PathBuf>) -> Vec<PathBuf> {
    [program_files, program_w6432, local_app_data.map(|p| p.join("Programs"))]
        .into_iter()
        .flatten()
        .map(|p| p.join("Git"))
        .collect()
}

/// `git_roots` from the environment.
fn env_git_roots() -> Vec<PathBuf> {
    let var = |k: &str| std::env::var_os(k).map(PathBuf::from);
    git_roots(var("ProgramFiles"), var("ProgramW6432"), var("LOCALAPPDATA"))
}

/// Git for Windows' `bin` and `usr\bin` folders that exist: where `bash.exe` and the unix tools live.
pub(crate) fn git_dirs() -> Vec<PathBuf> {
    env_git_roots()
        .into_iter()
        .flat_map(|r| [r.join("bin"), r.join("usr").join("bin")])
        .filter(|d| d.is_dir())
        .collect()
}

/// The first `bash.exe` under the given Git roots, as a forward-slash path.
pub(crate) fn find_git_bash(roots: &[PathBuf]) -> Option<String> {
    roots
        .iter()
        .map(|r| r.join("bin").join("bash.exe"))
        .find(|p| p.is_file())
        .map(|p| p.to_string_lossy().replace('\\', "/"))
}

impl Shell {
    /// The shell for this computer: zsh on macOS and Linux; on Windows Git Bash when installed,
    /// else `PowerShell`.
    pub(crate) fn host() -> Self {
        if cfg!(windows) {
            find_git_bash(&env_git_roots()).map_or(Self::Ps, Self::GitBash)
        } else if cfg!(target_os = "linux") && !Path::new("/bin/zsh").exists() {
            // Stock Linux has no zsh: bash is always there.
            Self::Bash
        } else {
            Self::Zsh
        }
    }

    /// The argv of a plain interactive shell.
    pub(crate) fn login_argv(&self) -> Vec<String> {
        match self {
            Self::Zsh => ZSH.map(String::from).to_vec(),
            Self::Bash => BASH.map(String::from).to_vec(),
            Self::GitBash(bash) => vec![bash.clone(), "-l".into(), "-i".into()],
            Self::Ps => vec!["powershell.exe".into(), "-NoLogo".into()],
        }
    }

    /// The argv that runs `bin args…` first and leaves the person at a prompt when it quits.
    pub(crate) fn launcher_argv(&self, bin: &str, args: &[String]) -> Vec<String> {
        let mut out = self.login_argv();
        match self {
            Self::Zsh | Self::Bash | Self::GitBash(_) => {
                let cmd = std::iter::once(shell_quote(bin))
                    .chain(args.iter().map(|a| shell_quote(a)))
                    .collect::<Vec<_>>()
                    .join(" ");
                let again = match self {
                    Self::GitBash(bash) => format!("{} -l -i", shell_quote(bash)),
                    Self::Bash => BASH.join(" "),
                    _ => ZSH.join(" "),
                };
                out.push("-c".into());
                out.push(format!("{cmd}; exec {again}"));
            }
            Self::Ps => {
                let line = std::iter::once(ps_quote(bin))
                    .chain(args.iter().map(|a| ps_quote(a)))
                    .collect::<Vec<_>>()
                    .join(" ");
                out.push("-NoExit".into());
                out.push("-Command".into());
                out.push(format!("& {line}"));
            }
        }
        out
    }
}

/// The `bash` that runs kun's `.sh` scripts: `/bin/bash`, or Git Bash on Windows.
pub(crate) fn bash_program() -> Option<PathBuf> {
    if cfg!(windows) {
        find_git_bash(&env_git_roots()).map(PathBuf::from)
    } else {
        Some(PathBuf::from("/bin/bash"))
    }
}
