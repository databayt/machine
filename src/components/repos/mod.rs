//! repos — the databayt repos on this computer, cloned into `<root>/<name>`. The root is a setting
//! (see `root.rs`): chosen in the app, else the installer's `reposDir`, else `~/Kun/repos`; clones
//! already there are adopted, never cloned again.
//!
//! Clone is shallow (50) unless asked for full, pull is `--ff-only` and nothing else, and removal
//! refuses when it would lose work. machine never pushes, never commits and never stores a git
//! credential. The state (`keep` or `sprint` per clone) lives in machine's data folder, never in the root.
//! `pack` calls [`sync_all`] to sync a profile's repos; agent chat reads [`local_paths`] for `--add-dir`.

use std::path::PathBuf;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

mod actions;
mod edit;
mod fresh;
mod git;
mod model;
mod ops;
mod org;
mod root;
mod scan;
mod state;
mod sync;

pub(crate) use fresh::{CodeState, code_state, fast_forward_main, fetch_main};
pub use model::LocalRepo;
pub use model::{
    Loss, LossKind, MoveBlock, OrgRepoArg, RepoEntry, RepoError, RepoFailure, RepoMode, RepoRow,
    RootInfo, RootSource, SweepReport,
};
pub use ops::{GITHUB_BASE, SyncEvent, SyncState, local_paths, local_repos, repos_root, sync_all};

/// The rows of the last `list` without a fetch, keyed by (root, org args, profile repos): 30 s in memory,
/// and on disk, so a launch answers from the last run and refreshes behind it (`repos://fresh`).
/// `list` with `fetch` bypasses it and refreshes it; every write command here, and `sync_all`, drops it.
static ROWS: crate::ttl::swr::Swr<String, Vec<RepoRow>> =
    crate::ttl::swr::Swr::new("repos_list", std::time::Duration::from_secs(30));

/// Drops the cached rows: a clone, pull, mode change, removal, remote or root change.
pub(crate) fn invalidate_rows() {
    ROWS.invalidate();
}

/// The clones' folders, for callers that need them as paths (agent chat's `--add-dir`).
#[must_use]
pub fn local_dirs() -> Vec<PathBuf> {
    repos_root().map(|r| local_paths(&r)).unwrap_or_default()
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("repos")
        .invoke_handler(actions::handler())
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
