//! Code mode: a run that starts in the repo's own clone.

use std::path::{Path, PathBuf};

use crate::{
    driver::DriverKind,
    pack,
    profile::{CodeAccess, Resolved},
};

use super::extras::brain_extras;

/// Set on a code-mode run so the CLAUDE.md files of its `--add-dir` folders load too (the CLI reads them
/// only with this on): the company brain's and the department pack's rules ride along the repo's own.
const ADDITIONAL_CLAUDE_MD: &str = "CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD";

/// True when `url` is the GitHub address of `databayt/<name>`, over https or ssh, with or without `.git`.
pub(super) fn databayt_url(url: &str, name: &str) -> bool {
    let url = url.trim().trim_end_matches('/');
    let url = url.strip_suffix(".git").unwrap_or(url);
    let Some((host, path)) = url.split_once("github.com") else {
        return false;
    };
    let host_ok = host.is_empty() || host.ends_with("//") || host.ends_with('@') || host.ends_with("://");
    host_ok && path.trim_start_matches([':', '/']) == format!("databayt/{name}")
}

/// Whether `dir` is a git checkout whose `origin` is github.com/databayt/`name`, read from `.git/config`
/// (no process). A worktree or a checkout without that origin is not one.
fn is_databayt_checkout(dir: &Path, name: &str) -> bool {
    let Ok(config) = std::fs::read_to_string(dir.join(".git/config")) else {
        return false;
    };
    let mut in_origin = false;
    for line in config.lines().map(str::trim) {
        if line.starts_with('[') {
            in_origin = line.replace(' ', "") == "[remote\"origin\"]";
        } else if in_origin
            && let Some((key, value)) = line.split_once('=')
            && key.trim() == "url"
        {
            return databayt_url(value, name);
        }
    }
    false
}

/// The folder a code-mode run starts in: the real clone of the turn's one repo, so the repo's own CLAUDE.md,
/// `.claude/settings.json` hooks, project skills and `.mcp.json` load as they do when it is typed in a terminal.
///
/// Only when the driver is Claude, the turn names a repo, the profile may write code and the turn is not a
/// task's (a task run reads its `TASK.md` from the workspace folder). The clone is `repos/<name>` (the
/// workspace's), else kun's own checkout for `kun`, else `~/<name>`; each must be a git checkout of
/// databayt/<name>. `None` leaves the run in its generated folder.
pub(super) fn code_cwd(
    kind: DriverKind,
    access: CodeAccess,
    repo: Option<&str>,
    is_task: bool,
    repos: &Path,
    home: &Path,
    kun: &Path,
) -> Option<PathBuf> {
    if kind != DriverKind::Claude || access != CodeAccess::Write || is_task {
        return None;
    }
    let name = repo.filter(|r| pack::valid_name(r))?;
    let mut candidates = vec![repos.join(name)];
    if name == "kun" {
        candidates.push(kun.to_path_buf());
    }
    candidates.push(home.join(name));
    candidates.into_iter().find(|d| is_databayt_checkout(d, name))
}

/// [`code_cwd`] on this computer: the profile, the repos folder, the home folder and kun's checkout.
pub(crate) fn code_clone(resolved: &Resolved, kind: DriverKind, repo: Option<&str>, is_task: bool, root: &Path) -> Option<PathBuf> {
    let home = dirs::home_dir()?;
    let kun = pack::kun_dir().ok()?;
    let repos = if resolved.explicit {
        pack::workspace(&resolved.profile).ok()?.repos
    } else {
        root.to_path_buf()
    };
    code_cwd(kind, resolved.profile.access.code, repo, is_task, &repos, &home, &kun)
}

/// Whether a run may be a code-mode one: a chat turn may (resuming `session`, which only works from the folder it
/// began in); a rewrite of the person's brief never starts in the repo.
#[derive(Clone, Copy)]
pub(super) enum CodeWish<'a> {
    Off,
    On { session: Option<&'a str> },
}

/// What a code-mode run adds on top of its folder: the company brain (unless the repo is kun itself, which
/// is the folder already), and never the workspace's `--settings` file, whose deny rules would stop the
/// commits and pushes the repo's own hooks and the person's request may need.
pub(super) fn code_extras(kind: DriverKind, repo: &str, kun: &Path) -> Vec<String> {
    if repo == "kun" {
        Vec::new()
    } else {
        brain_extras(kind, &[], kun)
    }
}

/// The environment of a code-mode run.
pub(super) fn code_env() -> Vec<(String, String)> {
    vec![(ADDITIONAL_CLAUDE_MD.to_owned(), "1".to_owned())]
}

/// The line a code-mode turn opens with, in the note's slot: where it is running.
pub(super) fn code_note(repo: &str) -> String {
    format!("Note: في المستودع {repo} \u{2014} in repo {repo}")
}
