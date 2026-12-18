//! The flags and folders that give a run its world: repos, the brain, a task's repos and the folders a message tagged.

use std::path::{Path, PathBuf};

use crate::{
    driver::DriverKind,
    network::{host::Host, valid_task_id},
    pack::Workspace,
    profile,
    tasks::{self, SEED_FILE},
};

use super::types::ChatError;

/// The flags that give a run its world: every repo of the profile that is on disk, then the
/// generated settings file. Only claude takes them.
pub(super) fn job_extras(kind: DriverKind, repos: &[String], ws: &Workspace) -> Vec<String> {
    if kind != DriverKind::Claude {
        return Vec::new();
    }
    let mut args = Vec::new();
    for name in repos {
        let dir = ws.repos.join(name);
        if dir.is_dir() {
            args.extend(["--add-dir".to_owned(), dir.display().to_string()]);
        }
    }
    args.extend([
        "--settings".to_owned(),
        ws.settings_file.display().to_string(),
    ]);
    args
}

/// The most `--add-dir` / `--settings` pairs a run may carry (the driver allows 32 args).
pub(super) const MAX_EXTRA_PAIRS: usize = 16;

/// `--add-dir` pairs for the task's repos that are not already in `extras`. Only claude takes them.
pub(super) fn task_extras(kind: DriverKind, extras: &[String], repo_dirs: &[PathBuf]) -> Vec<String> {
    if kind != DriverKind::Claude {
        return Vec::new();
    }
    let mut out = Vec::new();
    for dir in repo_dirs {
        let shown = dir.display().to_string();
        if extras.len() / 2 + out.len() / 2 >= MAX_EXTRA_PAIRS {
            break;
        }
        if !extras.contains(&shown) {
            out.extend(["--add-dir".to_owned(), shown]);
        }
    }
    out
}

/// The company brain's folders a run may read: kun's `.claude/memory` and `content/docs`, the
/// ones that exist. Only claude takes them (`--add-dir`), and never past [`MAX_EXTRA_PAIRS`].
pub(super) fn brain_extras(kind: DriverKind, extras: &[String], kun: &Path) -> Vec<String> {
    let dirs: Vec<PathBuf> = [".claude/memory", "content/docs"]
        .iter()
        .map(|d| kun.join(d))
        .filter(|d| d.is_dir())
        .collect();
    task_extras(kind, extras, &dirs)
}

/// What a task run adds: its repos as `--add-dir`, read from the `TASK.md` that `start` wrote
/// into the working folder. Refuses a task that was not started here.
pub(super) fn task_setup(
    cwd: &str,
    task_id: &str,
    kind: DriverKind,
    extras: &[String],
    host: &impl Host,
    profile: &profile::MachineProfile,
) -> Result<Vec<String>, ChatError> {
    if !valid_task_id(task_id) {
        return Err(ChatError::BadTask);
    }
    let seed = std::fs::read_to_string(Path::new(cwd).join(SEED_FILE))
        .map_err(|_| ChatError::TaskNotStarted)?;
    let mut names = tasks::readiness::seed_repos(&seed, task_id).ok_or(ChatError::TaskNotStarted)?;
    // A repo the profile does not list never joins the run, whatever the seed names.
    names.retain(|n| profile::repo_allowed(profile, n));
    Ok(task_extras(
        kind,
        extras,
        &tasks::task_repo_dirs(host, &names),
    ))
}

/// The most folders a message may tag.
const MAX_TAG_DIRS: usize = 8;

/// The folders of `raw` (absolute paths the person tagged or attached) a run may be given: each must be an
/// existing folder (canonicalized), at most 8. `/`, the home folder itself and any folder that contains it stay
/// a mention only, and so does the repos root and a folder that contains it. A folder inside the repos root
/// whose repo the profile does not list is skipped: a profile that limits repos keeps its limit. A synced cloud folder
/// (Google Drive, iCloud…) or a folder inside one may be granted; the folder that holds the synced folders
/// (`~/Library/CloudStorage`) may not. An archive path (`hidrive:archive/…`) is not a folder on disk and is never granted.
/// Pure but for the disk.
pub(crate) fn tagged_dirs(raw: &[String], home: &Path, root: &Path, profile: &profile::MachineProfile) -> Vec<PathBuf> {
    let home = std::fs::canonicalize(home).unwrap_or_else(|_| home.to_path_buf());
    let root = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
    let synced = crate::files::synced_roots(&home);
    let mut out: Vec<PathBuf> = Vec::new();
    for text in raw {
        if out.len() >= MAX_TAG_DIRS {
            break;
        }
        let path = Path::new(text);
        if text.contains('\0') || !path.is_absolute() {
            continue;
        }
        let Ok(dir) = std::fs::canonicalize(path) else { continue };
        if !dir.is_dir() || dir.parent().is_none() || home.starts_with(&dir) || root.starts_with(&dir) {
            continue;
        }
        // A folder that holds a synced cloud folder (not that folder itself) would hand over every service at once.
        if synced.iter().any(|s| s != &dir && s.starts_with(&dir)) {
            continue;
        }
        if let Ok(inside) = dir.strip_prefix(&root) {
            let repo = inside.components().next().map(|c| c.as_os_str().to_string_lossy().into_owned());
            if repo.is_none_or(|r| !profile::repo_allowed(profile, &r)) {
                continue;
            }
        }
        if !out.contains(&dir) {
            out.push(dir);
        }
    }
    // Compared in canonical form, handed over in the plain one: agents add `/` to a folder, which names nothing after `\\?\`.
    out.iter().map(|d| crate::files::plain(d)).collect()
}

/// A free route's run loads kun's own server and nothing else (`--strict-mcp-config`): a free provider can read what it is
/// sent, and the person's other servers (mail, support cases, CRM) must not reach it. Without kun's catalog the list is
/// empty, never wider. Blocking.
pub(super) fn free_extras(kun: Option<&Path>, dir: &Path) -> Result<Vec<String>, ChatError> {
    let servers = kun.and_then(|k| crate::pack::mcp_servers(k, &["kun".to_owned()])).unwrap_or_else(|| serde_json::json!({}));
    let body = serde_json::json!({ "mcpServers": servers }).to_string();
    let io = |e: std::io::Error| ChatError::Pack(crate::pack::PackError::Profile(e.to_string()));
    std::fs::create_dir_all(dir).map_err(io)?;
    let file = dir.join("mcp-free.json");
    if std::fs::read_to_string(&file).ok().as_deref() != Some(body.as_str()) {
        let tmp = dir.join(format!("mcp-free.{}.tmp", std::process::id()));
        std::fs::write(&tmp, &body).map_err(io)?;
        std::fs::rename(&tmp, &file).map_err(io)?;
    }
    Ok(vec!["--mcp-config".into(), file.display().to_string(), crate::driver::STRICT_MCP.into(), "on".into()])
}
