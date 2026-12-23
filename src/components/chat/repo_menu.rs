//! The repository menu: the repos a run may be limited to.
//!
//! One fixed list of databayt repos, the same in every department and on every machine, hogwarts
//! first and the default. A repo not cloned here is cloned from github.com/databayt when picked.
//! One list feeds both the menu (`repo_menu`) and the check behind every run (`validate_repo`).

use serde::Serialize;
use ts_rs::TS;

/// The repo that leads the menu and is the default.
pub const FIRST: &str = "hogwarts";

/// The menu, in order: databayt repos on GitHub.
pub const REPOS: [&str; 9] = ["hogwarts", "mkan", "codebase", "kun", "machine", "marketing", "crm", "catalog", "sajiyah"];

/// One row of the menu.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "chat/types.ts")]
pub struct RepoEntry {
    /// The repo's name: its GitHub name and its folder.
    pub name: String,
    /// A word shown instead of the name; none of the fixed repos has one.
    pub word: Option<String>,
}

/// The menu: [`REPOS`], hogwarts first.
#[must_use]
pub fn menu() -> Vec<RepoEntry> {
    REPOS.iter().map(|n| RepoEntry { name: (*n).to_owned(), word: None }).collect()
}

/// The menu this machine may use: [`menu`] filtered by [`crate::profile::repo_allowed`], in menu
/// order (hogwarts first). Lives here, not in `profile`, so `profile` never depends on `chat`.
#[must_use]
pub fn allowed_menu(p: &crate::profile::MachineProfile) -> Vec<RepoEntry> {
    menu().into_iter().filter(|e| crate::profile::repo_allowed(p, &e.name)).collect()
}

/// True when `name` is on the menu.
#[must_use]
pub fn on_menu(name: &str) -> bool {
    REPOS.contains(&name)
}
