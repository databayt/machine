use std::{fs, path::Path};

use super::{
    git,
    model::{RepoEntry, RepoError, RepoMode, SweepReport, io_err},
    ops::{GITHUB_BASE, remote_name, valid},
    state,
};

/// Switches a clone between `keep` and `sprint`. A sprint clone carries its sprint's name.
///
/// # Errors
/// When the repo is not cloned.
pub(super) fn set_mode_in(
    root: &Path,
    name: &str,
    mode: RepoMode,
    sprint: Option<String>,
) -> Result<(), RepoError> {
    valid(name)?;
    if !git::is_repo(&root.join(name)) {
        return Err(RepoError::NotCloned(name.to_owned()));
    }
    let mut st = state::load(root);
    let added_at = st.get(name).map_or_else(state::now, |e| e.added_at);
    let sprint = if mode == RepoMode::Sprint {
        sprint.filter(|s| !s.trim().is_empty())
    } else {
        None
    };
    st.insert(
        name.to_owned(),
        RepoEntry {
            mode,
            sprint,
            added_at,
        },
    );
    state::save(root, &st)
}

/// Deletes a clone, but only when nothing would be lost.
///
/// # Errors
/// [`RepoError::Refused`] listing the losses when there are any; `NotCloned` when it is not there.
pub(super) fn remove_in(root: &Path, name: &str) -> Result<(), RepoError> {
    valid(name)?;
    let dir = root.join(name);
    let meta = fs::symlink_metadata(&dir).map_err(|_| RepoError::NotCloned(name.to_owned()))?;
    if !meta.is_dir() {
        // A symlink or a file is not a clone this app made; it is never followed or deleted.
        return Err(RepoError::BadName(name.to_owned()));
    }
    if git::is_repo(&dir) {
        let losses = git::losses(&dir)?;
        if !losses.is_empty() {
            return Err(RepoError::Refused {
                name: name.to_owned(),
                losses,
            });
        }
    }
    fs::remove_dir_all(&dir).map_err(io_err(&dir))?;
    let mut st = state::load(root);
    if st.remove(name).is_some() {
        state::save(root, &st)?;
    }
    Ok(())
}

/// Points `origin` at another databayt URL. Only `https://github.com/databayt/<name>[.git]` is allowed:
/// no credentials in the URL, no other host. A read-only profile therefore stays https read-only.
///
/// # Errors
/// On any other URL, or when the repo is not cloned.
pub(super) fn set_remote_in(root: &Path, name: &str, url: &str) -> Result<(), RepoError> {
    valid(name)?;
    if remote_name(url).is_none() {
        return Err(RepoError::BadRemote(url.to_owned()));
    }
    let dir = root.join(name);
    if !git::is_repo(&dir) {
        return Err(RepoError::NotCloned(name.to_owned()));
    }
    git::set_origin(&dir, url)
}

/// The GitHub page of a repo: its origin when that is a databayt URL, else `https://github.com/databayt/<name>`.
///
/// # Errors
/// On a bad name.
pub(super) fn remote_url_in(root: &Path, name: &str) -> Result<String, RepoError> {
    valid(name)?;
    let page = |n: &str| format!("{GITHUB_BASE}/{n}");
    Ok(git::origin(&root.join(name))
        .as_deref()
        .and_then(remote_name)
        .map_or_else(|| page(name), page))
}

/// Removes sprint-mode clones whose sprint is not `current_sprint` any more, when they are clean and
/// fully pushed. The rest stay and are reported. A sprint clone with no sprint name is never swept.
///
/// # Errors
/// When the state file cannot be written.
pub(super) fn sweep_in(root: &Path, current_sprint: &str) -> Result<SweepReport, RepoError> {
    let mut report = SweepReport::default();
    for (name, entry) in state::load(root) {
        let ended = entry.mode == RepoMode::Sprint
            && entry.sprint.as_deref().is_some_and(|s| s != current_sprint);
        if !ended {
            continue;
        }
        match remove_in(root, &name) {
            Ok(()) => report.removed.push(name),
            Err(RepoError::NotCloned(_)) => {
                let mut st = state::load(root);
                st.remove(&name);
                state::save(root, &st)?;
            }
            Err(_) => report.kept.push(name),
        }
    }
    Ok(report)
}
