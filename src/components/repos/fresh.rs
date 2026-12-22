//! Whether a checkout's code is the same as `origin/main`, and the one safe way to bring it there. For the sales runner:
//! two computers that send must run the same code. Nothing here discards, stashes or commits anything.

use std::{path::Path, time::Duration};

use super::git;

/// A git that waits this long on the network is given up (and killed with its future).
const NET_LIMIT: Duration = Duration::from_mins(2);

/// What the asked-for paths look like against `origin/main` as last fetched.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct CodeState {
    /// Changed or new files in the paths, not committed.
    pub(crate) dirty: bool,
    /// The committed files in the paths are not those of `origin/main` (behind it or ahead of it).
    pub(crate) differs: bool,
    /// `origin/main` has commits this checkout lacks, in any path.
    pub(crate) behind: bool,
}

/// Reads [`CodeState`] for `paths`. Blocking; no network.
pub(crate) fn code_state(dir: &Path, paths: &[&str]) -> Option<CodeState> {
    let limited = |lead: &[&str]| {
        let args: Vec<&str> = lead.iter().chain(&["--"]).chain(paths).copied().collect();
        git::std_git(dir, &args)
    };
    let dirty = !limited(&["status", "--porcelain", "--untracked-files=all"])?.is_empty();
    let differs = !limited(&["diff", "--name-only", "HEAD", "origin/main"])?.is_empty();
    let behind = git::std_git(dir, &["rev-list", "--count", "HEAD..origin/main"])? != "0";
    Some(CodeState { dirty, differs, behind })
}

async fn network(dir: &Path, args: &[&str]) -> Result<(), String> {
    let args: Vec<String> = args.iter().map(|a| (*a).to_owned()).collect();
    tokio::time::timeout(NET_LIMIT, git::run(&args, Some(dir), &mut |_| {})).await.map_err(|_| "git timed out".to_owned())?
}

/// Refreshes `origin/main`.
pub(crate) async fn fetch_main(dir: &Path) -> Result<(), String> {
    network(dir, &["fetch", "--quiet", "origin", "main"]).await
}

/// Fast-forwards to `origin/main`, only on the `main` branch. git itself refuses when local changes would be overwritten.
pub(crate) async fn fast_forward_main(dir: &Path) -> Result<(), String> {
    if git::branch(dir) != "main" {
        return Err("not on main".to_owned());
    }
    network(dir, &["merge", "--ff-only", "--quiet", "origin/main"]).await
}

#[cfg(test)]
#[path = "fresh_test.rs"]
mod tests;
