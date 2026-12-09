//! What a check or a heal touches on this computer, behind one trait so the decisions in
//! `health.rs` and the gate in `tasks` are tested with a fake. `RealHost` is the only
//! implementation that reads disks, runs git, or calls catalog/pack/driver.

use std::path::PathBuf;

use super::model::LocalRepo;
use crate::catalog;

pub use super::repos::{held_task, set_held_task};
pub use super::real_host::RealHost;

pub trait Host: Send + Sync {
    fn driver_installed(&self) -> bool;
    /// Ids of catalog items installed but out of date.
    fn outdated_items(&self) -> Vec<String>;
    /// Catalog item ids with their status, for the task gate; `None` when the registry is missing.
    fn item_states(&self) -> Option<Vec<(String, catalog::ItemStatus)>>;
    /// Catalog ids this profile may use; `None` means all.
    fn allowed_items(&self) -> Option<Vec<String>>;
    /// Repos the profile may use; empty means any.
    fn allowed_repos(&self) -> Vec<String>;
    /// The clones as git last saw them: local state only, no network. Behind/ahead count against the
    /// remote refs the last fetch left, so they can lag by up to one fetch.
    fn repos(&self) -> Vec<LocalRepo>;
    /// [`Self::repos`] after a `git fetch` in every clone (a network trip per clone: seconds).
    fn fetch_repos(&self) -> Vec<LocalRepo> {
        self.repos()
    }
    fn repo_paths(&self) -> Vec<PathBuf>;
    fn workspace_ready(&self) -> bool;
    fn disk_free_bytes(&self) -> Option<u64>;
    /// Commits the kun checkout is behind its upstream; `None` when it is not a git checkout.
    fn kun_behind(&self) -> Option<u32>;
    fn login(&self) -> String;
    fn current_task(&self) -> Option<String>;
    /// # Errors
    /// When the action fails; the reason is shown to the person.
    fn reinstall(&self, id: &str) -> Result<(), String>;
    /// # Errors
    /// When the action fails; the reason is shown to the person.
    fn pull_repo(&self, name: &str) -> Result<(), String>;
    /// # Errors
    /// When the action fails; the reason is shown to the person.
    fn prepare_workspace(&self) -> Result<(), String>;
    /// # Errors
    /// When the action fails; the reason is shown to the person.
    fn pull_kun(&self) -> Result<(), String>;
    /// Removes clones whose sprint ended (only when nothing would be lost); returns what it did.
    fn sweep(&self) -> Vec<String>;
    /// Failing readiness steps whose fix is `auto` and that are still under the attempt cap.
    fn failing_steps(&self) -> Vec<String> {
        Vec::new()
    }
    /// The token pool's light, from `~/.claude/state/harvest.json`; `None` where there is no pool.
    fn pool(&self) -> Option<crate::brain::pool::PoolHealth> {
        None
    }
    /// Fixes one readiness step through kun's provision script.
    /// # Errors
    /// When the step is still failing or the runner could not run.
    fn heal_step(&self, _id: &str) -> Result<(), String> {
        Err("readiness steps are not available here".to_owned())
    }
    /// The doctor's verdict here (from the latest readiness state); unknown, which never blocks,
    /// when kun has no catalog or no run has left a state.
    fn gate(&self) -> crate::readiness::GateView {
        crate::readiness::GateView::default()
    }
    /// The readiness summary the heartbeat carries.
    fn readiness(&self) -> Option<crate::readiness::ReadinessBeat> {
        None
    }
    /// What this machine can lend; `None` when nothing could be read.
    fn resources(&self) -> Option<super::resources::Resources> {
        None
    }
    /// The pool opt-in from Settings.
    fn share(&self) -> Option<crate::settings::ShareSettings> {
        None
    }
}

/// A scripted machine for the tests of `health`, `tasks` and `chat`.
#[cfg(test)]
pub mod fake {
    use std::sync::Mutex;

    use super::{Host, LocalRepo, PathBuf, catalog};

    #[derive(Default)]
    pub struct FakeHost {
        pub driver: bool,
        pub outdated: Vec<String>,
        pub items: Vec<(String, catalog::ItemStatus)>,
        pub allowed_items: Option<Vec<String>>,
        pub allowed_repos: Vec<String>,
        pub repos: Vec<LocalRepo>,
        pub paths: Vec<PathBuf>,
        pub workspace: bool,
        pub disk: Option<u64>,
        pub kun_behind: Option<u32>,
        pub login: String,
        pub task: Option<String>,
        pub fail: Vec<String>,
        pub swept: Vec<String>,
        /// Failing readiness steps the host reports as auto-fixable.
        pub steps: Vec<String>,
        pub resources: Option<super::super::resources::Resources>,
        pub share: Option<crate::settings::ShareSettings>,
        /// Every heal the host was asked to do, in order.
        pub calls: Mutex<Vec<String>>,
    }

    impl FakeHost {
        fn act(&self, what: &str) -> Result<(), String> {
            self.calls.lock().unwrap().push(what.to_owned());
            if self.fail.iter().any(|f| f == what) {
                Err("boom".to_owned())
            } else {
                Ok(())
            }
        }

        /// # Panics
        /// When the call log is poisoned.
        pub fn calls(&self) -> Vec<String> {
            self.calls.lock().unwrap().clone()
        }
    }

    impl Host for FakeHost {
        fn driver_installed(&self) -> bool {
            self.driver
        }
        fn outdated_items(&self) -> Vec<String> {
            self.outdated.clone()
        }
        fn item_states(&self) -> Option<Vec<(String, catalog::ItemStatus)>> {
            Some(self.items.clone())
        }
        fn allowed_items(&self) -> Option<Vec<String>> {
            self.allowed_items.clone()
        }
        fn allowed_repos(&self) -> Vec<String> {
            self.allowed_repos.clone()
        }
        fn repos(&self) -> Vec<LocalRepo> {
            self.repos.clone()
        }
        fn repo_paths(&self) -> Vec<PathBuf> {
            self.paths.clone()
        }
        fn workspace_ready(&self) -> bool {
            self.workspace
        }
        fn disk_free_bytes(&self) -> Option<u64> {
            self.disk
        }
        fn kun_behind(&self) -> Option<u32> {
            self.kun_behind
        }
        fn login(&self) -> String {
            self.login.clone()
        }
        fn current_task(&self) -> Option<String> {
            self.task.clone()
        }
        fn reinstall(&self, id: &str) -> Result<(), String> {
            self.act(&format!("catalog:{id}"))
        }
        fn pull_repo(&self, name: &str) -> Result<(), String> {
            self.act(&format!("repo:{name}"))
        }
        fn prepare_workspace(&self) -> Result<(), String> {
            self.act("workspace")
        }
        fn pull_kun(&self) -> Result<(), String> {
            self.act("kun")
        }
        fn sweep(&self) -> Vec<String> {
            self.swept.clone()
        }
        fn failing_steps(&self) -> Vec<String> {
            self.steps.clone()
        }
        fn heal_step(&self, id: &str) -> Result<(), String> {
            self.act(&format!("step:{id}"))
        }
        fn resources(&self) -> Option<super::super::resources::Resources> {
            self.resources.clone()
        }
        fn share(&self) -> Option<crate::settings::ShareSettings> {
            self.share.clone()
        }
    }
}
