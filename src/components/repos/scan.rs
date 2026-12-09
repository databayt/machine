use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};

use super::{
    git,
    model::{LocalRepo, OrgRepoArg, RepoMode, RepoRow},
    ops::remote_name,
    state,
};

/// The home folders macOS guards with a privacy prompt. Looking for `.git` inside one asks the person
/// for access on every launch, and no databayt clone lives there, so the home scan never opens them.
const PRIVATE_FOLDERS: [&str; 9] =
    ["Desktop", "Documents", "Downloads", "Library", "Movies", "Music", "Pictures", "Public", "Applications"];

/// Whether `name`, a folder directly under home, is one macOS guards with a privacy prompt.
#[must_use]
pub(super) fn private_folder(name: &str) -> bool {
    PRIVATE_FOLDERS.contains(&name)
}

/// The folders under `root` that are git clones, sorted by name. Agent chat adds these with `--add-dir`.
///
/// When the root is the home folder, only clones of a databayt repo count: the other repos there
/// are the person's own and are neither listed nor reported.
#[must_use]
pub fn local_paths(root: &Path) -> Vec<PathBuf> {
    let is_home = dirs::home_dir().is_some_and(|h| h == root);
    let mut paths: Vec<PathBuf> = fs::read_dir(root)
        .into_iter()
        .flatten()
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .filter(|e| crate::pack::valid_name(&e.file_name().to_string_lossy()))
        .filter(|e| !is_home || !private_folder(&e.file_name().to_string_lossy()))
        .map(|e| e.path())
        .filter(|p| git::is_repo(p))
        .filter(|p| !is_home || git::origin(p).as_deref().and_then(remote_name).is_some())
        .collect();
    paths.sort();
    paths
}

/// The clones under `root` with their branch, ahead/behind and dirty state. `fetch` first refreshes
/// each one from its remote (slow, needs the network).
#[must_use]
pub(super) fn local_repos_with(root: &Path, fetch: bool) -> Vec<LocalRepo> {
    let state = state::load(root);
    let state = &state;
    let dirs = local_paths(root);
    // Each clone costs several git spawns (a fetch, when asked, is a network trip): probe them in
    // parallel, a few threads at a time, so the page waits for the slowest clone, not the sum.
    let per = dirs.len().div_ceil(PROBE_THREADS).max(1);
    std::thread::scope(|scope| {
        let handles: Vec<_> = dirs
            .chunks(per)
            .map(|chunk| {
                scope.spawn(move || {
                    chunk
                        .iter()
                        .map(|dir| probe_clone(dir, state, fetch))
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        handles
            .into_iter()
            .flat_map(|h| h.join().unwrap_or_default())
            .collect()
    })
}

/// How many clones are probed at once.
const PROBE_THREADS: usize = 8;

fn probe_clone(dir: &Path, state: &state::State, fetch: bool) -> LocalRepo {
    if fetch {
        git::fetch(dir);
    }
    let name = dir
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let entry = state.get(&name);
    let (ahead, behind) = git::ahead_behind(dir);
    LocalRepo {
        mode: entry.map_or(RepoMode::Keep, |e| e.mode),
        sprint: entry.and_then(|e| e.sprint.clone()),
        branch: git::branch(dir),
        behind,
        ahead,
        dirty: git::porcelain(dir).is_ok_and(|(t, u)| t + u > 0),
        name,
    }
}

/// [`local_repos_with`] without a fetch.
#[must_use]
pub fn local_repos(root: &Path) -> Vec<LocalRepo> {
    local_repos_with(root, false)
}

/// The page's rows: every org repo (or, with no org list, every profile repo) merged with what is on disk,
/// plus clones that belong to neither. Sorted by name.
#[must_use]
pub(super) fn rows(
    root: &Path,
    org: &[OrgRepoArg],
    profile_repos: &[String],
    fetch: bool,
) -> Vec<RepoRow> {
    let mut local: BTreeMap<String, LocalRepo> = local_repos_with(root, fetch)
        .into_iter()
        .map(|r| (r.name.clone(), r))
        .collect();
    let listed: Vec<OrgRepoArg> = if org.is_empty() {
        profile_repos
            .iter()
            .map(|name| OrgRepoArg {
                name: name.clone(),
                ..OrgRepoArg::default()
            })
            .collect()
    } else {
        org.to_vec()
    };
    let mut out: Vec<RepoRow> = listed
        .into_iter()
        .map(|o| {
            let l = local.remove(&o.name);
            row(&o.name, o.description, o.private, l.as_ref())
        })
        .collect();
    out.extend(
        local
            .into_values()
            .map(|l| row(&l.name, None, false, Some(&l))),
    );
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

fn row(
    name: &str,
    description: Option<String>,
    private: bool,
    local: Option<&LocalRepo>,
) -> RepoRow {
    RepoRow {
        name: name.to_owned(),
        description,
        private,
        local: local.is_some(),
        mode: local.as_ref().map(|l| l.mode),
        sprint: local.as_ref().and_then(|l| l.sprint.clone()),
        branch: local.as_ref().map(|l| l.branch.clone()).unwrap_or_default(),
        behind: local.as_ref().map_or(0, |l| l.behind),
        ahead: local.as_ref().map_or(0, |l| l.ahead),
        dirty: local.as_ref().is_some_and(|l| l.dirty),
    }
}
