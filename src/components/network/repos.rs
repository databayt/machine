use std::{path::{Path, PathBuf}, process::{Command, Stdio}};

use super::model::{LocalRepo, RepoMode};
use crate::{pack, repos};

pub(super) fn git(dir: &Path, args: &[&str]) -> Option<String> {
    let out = crate::quiet::hidden(Command::new("git"))
        .arg("-C")
        .arg(dir)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).trim().to_owned())
}

/// `(behind, ahead)` against the upstream, as of the last fetch; `None` without an upstream.
pub(super) fn behind_ahead(dir: &Path) -> Option<(u32, u32)> {
    let text = git(dir, &["rev-list", "--left-right", "--count", "@{u}...HEAD"])?;
    let (b, a) = text.split_once(char::is_whitespace)?;
    Some((b.trim().parse().ok()?, a.trim().parse().ok()?))
}

pub(super) fn pull_ff(dir: &Path) -> Result<(), String> {
    let out = crate::quiet::hidden(Command::new("git"))
        .arg("-C")
        .arg(dir)
        .args(["pull", "--ff-only", "--quiet"])
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr)
            .trim()
            .chars()
            .take(200)
            .collect())
    }
}

/// `git fetch` in every clone under `root`. One fetch per clone is a network trip: run them side by
/// side, a few at a time.
pub(super) fn fetch_all(root: &Path) {
    let dirs = repos::local_paths(root);
    let per = dirs.len().div_ceil(8).max(1);
    std::thread::scope(|scope| {
        for chunk in dirs.chunks(per) {
            scope.spawn(move || {
                for dir in chunk {
                    let _ = git(dir, &["fetch", "--quiet"]);
                }
            });
        }
    });
}

/// The clones under the workspace's `repos/` folder, read by the repos feature (no network).
pub(super) fn scan_repos(root: &Path) -> Vec<LocalRepo> {
    repos::local_repos(root)
        .into_iter()
        .map(|r| LocalRepo {
            name: r.name,
            mode: match r.mode {
                repos::RepoMode::Keep => RepoMode::Keep,
                repos::RepoMode::Sprint => RepoMode::Sprint,
            },
            branch: r.branch,
            behind: r.behind,
            ahead: r.ahead,
            dirty: r.dirty,
        })
        .collect()
}

/// Where this machine's clones are (the repos feature owns the location).
pub(super) fn repos_root() -> Option<PathBuf> {
    repos::repos_root().ok()
}

/// The task this machine started and has not released or finished, kept in `task.json`.
fn task_file() -> Option<PathBuf> {
    pack::machine_dir().ok().map(|d| d.join("task.json"))
}

/// The id of the task this machine holds, if any.
#[must_use]
pub fn held_task() -> Option<String> {
    let text = std::fs::read_to_string(task_file()?).ok()?;
    serde_json::from_str::<serde_json::Value>(&text)
        .ok()?
        .get("id")?
        .as_str()
        .map(str::to_owned)
}

/// Remembers (`Some`) or forgets (`None`) the held task.
///
/// # Errors
/// When the file cannot be written.
pub fn set_held_task(id: Option<&str>) -> Result<(), String> {
    let path = task_file().ok_or("no home folder")?;
    match id {
        Some(id) => {
            if let Some(dir) = path.parent() {
                std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
            }
            std::fs::write(&path, serde_json::json!({ "id": id }).to_string())
                .map_err(|e| e.to_string())
        }
        None => match std::fs::remove_file(&path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e.to_string()),
        },
    }
}
