use std::{
    fs,
    path::{Path, PathBuf},
};

use super::{shell::Shell, types::TerminalError};
use crate::launchers::LauncherSpec;

/// What to start: the zsh argv, the folder, and how the tab is named by default.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Plan {
    pub argv: Vec<String>,
    pub cwd: PathBuf,
    /// `local`, or the launcher id.
    pub lane: String,
    /// The default tab name, before `Local (2)`-style numbering.
    pub base: String,
}

fn fable(s: &str) -> bool {
    s.to_ascii_lowercase().contains("fable")
}

/// `$HOME/kun` when it exists, else `$HOME`.
pub(crate) fn default_cwd(home: &Path) -> PathBuf {
    let kun = home.join("kun");
    if kun.is_dir() { kun } else { home.to_path_buf() }
}

/// A conversation file the person (through the page) points an agent at, and the one folder it must be in.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Context<'a> {
    pub path: &'a str,
    pub dir: &'a Path,
}

/// The one thing an agent is told when it starts with a conversation. Built from a constant and the
/// Rust-checked path; the page supplies nothing of it.
pub(crate) fn opening_sentence(path: &str) -> String {
    format!("Read the file {path} first: it is a conversation I am carrying over from another tool. Then wait for my next message.")
}

/// `path` is a regular `.md` file directly inside `dir` once links and `..` are resolved (a link out of
/// the folder resolves to somewhere else and is refused). Returns the resolved path.
fn checked_context(path: &str, dir: &Path) -> Result<PathBuf, TerminalError> {
    let refused = || TerminalError::Refused("context file");
    let given = PathBuf::from(path);
    if !given.is_absolute() {
        return Err(refused());
    }
    let file = fs::canonicalize(&given).map_err(|_| refused())?;
    let home = fs::canonicalize(dir).map_err(|_| refused())?;
    let md = file.extension().is_some_and(|e| e == "md");
    if file.parent() != Some(home.as_path()) || !md || !fs::metadata(&file).is_ok_and(|m| m.is_file()) {
        return Err(refused());
    }
    Ok(file)
}

/// Lane → the argv that runs it, inside `shell`. `None` or `local` is the person's own shell; anything else must
/// be a launcher id, run inside a shell so quitting the agent leaves the prompt. Pure apart from
/// folder checks.
///
/// With a `context`, the launcher's opening prompt is added to its arguments: one more word, or its
/// flag then the word, quoted like every other argument.
///
/// # Errors
/// When the lane is not in `specs`, anything names `fable`, the folder is not one, or the context is
/// not a file in the handoff folder or the lane takes no opening prompt.
pub(crate) fn plan(
    shell: &Shell,
    lane: Option<&str>,
    specs: &[LauncherSpec],
    cwd: Option<&str>,
    home: &Path,
    context: Option<Context<'_>>,
) -> Result<Plan, TerminalError> {
    let lane = lane.map(str::trim).filter(|l| !l.is_empty() && *l != "local");
    let spec = match lane {
        None => None,
        Some(l) => Some(
            specs
                .iter()
                .find(|s| s.id == l)
                .ok_or_else(|| TerminalError::Unknown(l.chars().take(32).collect()))?,
        ),
    };
    if let (Some(l), Some(spec)) = (lane, spec)
        && (fable(l) || fable(&spec.bin) || spec.args.iter().any(|a| fable(a)))
    {
        return Err(TerminalError::Refused("model"));
    }
    if cwd.is_some_and(fable) {
        return Err(TerminalError::Refused("model"));
    }
    let cwd = match cwd.map(str::trim).filter(|c| !c.is_empty()) {
        Some(c) => {
            let p = PathBuf::from(c);
            if !p.is_absolute() || !p.is_dir() {
                return Err(TerminalError::Refused("cwd is not a folder"));
            }
            p
        }
        None => default_cwd(home),
    };
    let Some(spec) = spec else {
        if context.is_some() {
            return Err(TerminalError::Refused("this agent takes no opening prompt"));
        }
        return Ok(Plan { argv: shell.login_argv(), cwd, lane: "local".into(), base: "Local".into() });
    };
    let mut args = spec.args.clone();
    if let Some(ctx) = context {
        let Some(seed) = spec.seed_arg.as_deref() else {
            return Err(TerminalError::Refused("this agent takes no opening prompt"));
        };
        let file = checked_context(ctx.path, ctx.dir)?;
        if seed != "positional" {
            args.push(seed.to_owned());
        }
        args.push(opening_sentence(&crate::files::plain(&file).to_string_lossy()));
    }
    Ok(Plan { argv: shell.launcher_argv(&spec.bin, &args), cwd, lane: spec.id.clone(), base: spec.name.clone() })
}
