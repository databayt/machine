use std::{fs, path::Path};

use serde::Serialize;
use ts_rs::TS;

use super::{
    git,
    model::{RepoError, io_err},
    ops::{DEFAULT_DEPTH, valid},
    state,
};

/// What happened to one repo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "repos/types.ts")]
pub enum SyncState {
    Cloning,
    Pulling,
    Done,
    Failed,
}

/// One progress step of a clone, a pull or `sync_all`; `message` carries git's progress or failure text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "repos/types.ts")]
pub struct SyncEvent {
    pub repo: String,
    pub state: SyncState,
    pub message: Option<String>,
}

fn event(repo: &str, state: SyncState, message: Option<String>) -> SyncEvent {
    SyncEvent {
        repo: repo.to_owned(),
        state,
        message,
    }
}

fn depth_args(depth: Option<u32>) -> Vec<String> {
    match depth.unwrap_or(DEFAULT_DEPTH) {
        0 => Vec::new(),
        n => vec!["--depth".into(), n.to_string()],
    }
}

/// Clones `<base>/<name>.git` into `<root>/<name>`: shallow (50) unless `depth` says otherwise, `0` for full.
/// Progress lines stream through `emit` when `progress` is set.
///
/// # Errors
/// On a bad name, an existing clone, or a git failure (also emitted as a `Failed` event).
pub(super) async fn clone_in(
    base: &str,
    root: &Path,
    name: &str,
    depth: Option<u32>,
    progress: bool,
    emit: &mut impl FnMut(SyncEvent),
) -> Result<(), RepoError> {
    valid(name)?;
    let dest = root.join(name);
    if dest.exists() {
        return Err(RepoError::AlreadyCloned(name.to_owned()));
    }
    fs::create_dir_all(root).map_err(io_err(root))?;
    emit(event(name, SyncState::Cloning, None));
    let mut args: Vec<String> = vec!["clone".into()];
    if progress {
        args.push("--progress".into());
    }
    args.extend(depth_args(depth));
    args.extend([
        "--".into(),
        format!("{base}/{name}.git"),
        dest.display().to_string(),
    ]);
    let result = git::run(&args, None, &mut |line| {
        if progress {
            emit(event(name, SyncState::Cloning, Some(line.to_owned())));
        }
    })
    .await;
    finish(root, name, result, emit)
}

/// Like [`clone_in`], but a clone already at `<root>/<name>` is adopted: recorded as `keep` and left
/// exactly as it is, never cloned again or touched.
///
/// # Errors
/// As [`clone_in`]; a folder that is there but is not a git clone is still `AlreadyCloned`.
pub(super) async fn clone_or_adopt_in(
    base: &str,
    root: &Path,
    name: &str,
    depth: Option<u32>,
    progress: bool,
    emit: &mut impl FnMut(SyncEvent),
) -> Result<(), RepoError> {
    valid(name)?;
    if git::is_repo(&root.join(name)) {
        state::ensure(root, name)?;
        emit(event(name, SyncState::Done, Some("already on this computer".to_owned())));
        return Ok(());
    }
    clone_in(base, root, name, depth, progress, emit).await
}

/// `git pull --ff-only` in an existing clone; nothing else ever moves a branch.
///
/// # Errors
/// When the repo is not cloned, or git refuses (diverged, offline).
pub(super) async fn pull_in(
    root: &Path,
    name: &str,
    progress: bool,
    emit: &mut impl FnMut(SyncEvent),
) -> Result<(), RepoError> {
    valid(name)?;
    let dir = root.join(name);
    if !git::is_repo(&dir) {
        return Err(RepoError::NotCloned(name.to_owned()));
    }
    emit(event(name, SyncState::Pulling, None));
    let args: Vec<String> = ["pull", "--ff-only"].map(String::from).to_vec();
    let result = git::run(&args, Some(&dir), &mut |line| {
        if progress {
            emit(event(name, SyncState::Pulling, Some(line.to_owned())));
        }
    })
    .await;
    finish(root, name, result, emit)
}

fn finish(
    root: &Path,
    name: &str,
    result: Result<(), String>,
    emit: &mut impl FnMut(SyncEvent),
) -> Result<(), RepoError> {
    match result {
        Ok(()) => {
            state::ensure(root, name)?;
            emit(event(name, SyncState::Done, None));
            Ok(())
        }
        Err(message) => {
            emit(event(name, SyncState::Failed, Some(message.clone())));
            Err(RepoError::Git(message))
        }
    }
}

/// Clones what is missing and fast-forwards what is there, one repo at a time. A failing repo is
/// reported and the rest still run. This is the profile sync `pack` calls.
///
/// # Errors
/// On a repo name that is not a plain name, or when `root` cannot be created.
pub async fn sync_all(
    root: &Path,
    names: &[String],
    base: &str,
    mut emit: impl FnMut(SyncEvent) + Send,
) -> Result<(), RepoError> {
    if let Some(bad) = names.iter().find(|n| !crate::pack::valid_name(n)) {
        return Err(RepoError::BadName(bad.clone()));
    }
    fs::create_dir_all(root).map_err(io_err(root))?;
    for name in names {
        // The failure is already an event; the loop goes on.
        let _ = if git::is_repo(&root.join(name)) {
            pull_in(root, name, false, &mut emit).await
        } else {
            clone_in(base, root, name, None, false, &mut emit).await
        };
    }
    super::invalidate_rows();
    Ok(())
}
