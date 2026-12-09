use std::path::PathBuf;

use super::{
    host::Host,
    model::LocalRepo,
    repos::{behind_ahead, fetch_all, git, held_task, pull_ff, repos_root, scan_repos},
};
use crate::{catalog, driver, pack, profile, repos};

pub struct RealHost;

impl RealHost {
    fn env() -> catalog::Env {
        catalog::Env::from_process()
    }

    fn scope(env: &catalog::Env) -> Option<std::collections::BTreeSet<String>> {
        let resolved = profile::current().ok()?;
        catalog::allowed_ids(env, &resolved.profile).ok().flatten()
    }
}

impl Host for RealHost {
    fn driver_installed(&self) -> bool {
        driver::detect().iter().any(|d| d.installed)
    }

    fn outdated_items(&self) -> Vec<String> {
        let env = Self::env();
        catalog::list_items_scoped(&env, Self::scope(&env).as_ref())
            .map(|items| {
                items
                    .into_iter()
                    .filter(|i| i.status == catalog::ItemStatus::Outdated)
                    .map(|i| i.id)
                    .collect()
            })
            .unwrap_or_default()
    }

    fn item_states(&self) -> Option<Vec<(String, catalog::ItemStatus)>> {
        let env = Self::env();
        catalog::list_items(&env)
            .ok()
            .map(|items| items.into_iter().map(|i| (i.id, i.status)).collect())
    }

    fn allowed_items(&self) -> Option<Vec<String>> {
        Self::scope(&Self::env()).map(|s| s.into_iter().collect())
    }

    fn allowed_repos(&self) -> Vec<String> {
        profile::current()
            .map(|r| {
                if r.explicit {
                    r.profile.repos
                } else {
                    Vec::new()
                }
            })
            .unwrap_or_default()
    }

    fn repos(&self) -> Vec<LocalRepo> {
        repos_root().map(|r| scan_repos(&r)).unwrap_or_default()
    }

    fn fetch_repos(&self) -> Vec<LocalRepo> {
        repos_root()
            .map(|r| {
                fetch_all(&r);
                scan_repos(&r)
            })
            .unwrap_or_default()
    }

    fn repo_paths(&self) -> Vec<PathBuf> {
        repos_root()
            .map(|root| repos::local_paths(&root))
            .unwrap_or_default()
    }

    fn workspace_ready(&self) -> bool {
        match profile::current() {
            Ok(r) if r.explicit => pack::workspace_root()
                .is_ok_and(|root| root.join(&r.profile.login).join("CLAUDE.md").is_file()),
            _ => true,
        }
    }

    fn disk_free_bytes(&self) -> Option<u64> {
        let dir = pack::workspace_root().ok().or_else(dirs::home_dir)?;
        // The workspace may not exist yet; ask about the nearest folder that does.
        let probe = dir.ancestors().find(|p| p.exists())?;
        fs4::available_space(probe).ok()
    }

    fn kun_behind(&self) -> Option<u32> {
        let dir = pack::kun_dir().ok()?;
        if !dir.join(".git").exists() {
            return None;
        }
        let _ = git(&dir, &["fetch", "--quiet"]);
        behind_ahead(&dir).map(|(b, _)| b)
    }

    fn login(&self) -> String {
        profile::current()
            .map(|r| r.profile.login)
            .unwrap_or_default()
    }

    fn current_task(&self) -> Option<String> {
        held_task()
    }

    fn reinstall(&self, id: &str) -> Result<(), String> {
        let env = Self::env();
        catalog::install_item_scoped(&env, id, Self::scope(&env).as_ref())
            .map(drop)
            .map_err(|e| e.to_string())
    }

    fn pull_repo(&self, name: &str) -> Result<(), String> {
        let root = repos_root().ok_or("no workspace")?;
        pull_ff(&root.join(name))
    }

    fn prepare_workspace(&self) -> Result<(), String> {
        let resolved = profile::current().map_err(|e| e.to_string())?;
        if resolved.explicit {
            pack::workspace(&resolved.profile)
                .map(drop)
                .map_err(|e| e.to_string())
        } else {
            Ok(())
        }
    }

    fn pull_kun(&self) -> Result<(), String> {
        let dir = pack::kun_dir().map_err(|e| e.to_string())?;
        // Setup rewrites copies under `.agents/skills`; put back the untouched ones so the pull is not refused.
        let _ = crate::engine::restore_skill_mirror(&dir);
        pull_ff(&dir)
    }

    fn sweep(&self) -> Vec<String> {
        Vec::new()
    }

    fn failing_steps(&self) -> Vec<String> {
        crate::readiness::failing_auto_steps()
    }

    fn heal_step(&self, id: &str) -> Result<(), String> {
        crate::readiness::heal_step(id)
    }

    fn pool(&self) -> Option<crate::brain::pool::PoolHealth> {
        Some(crate::brain::pool::current_health())
    }

    fn gate(&self) -> crate::readiness::GateView {
        crate::readiness::gate()
    }

    fn readiness(&self) -> Option<crate::readiness::ReadinessBeat> {
        crate::readiness::beat()
    }

    fn resources(&self) -> Option<super::resources::Resources> {
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_secs());
        Some(super::resources::real(self.disk_free_bytes(), now))
    }

    fn share(&self) -> Option<crate::settings::ShareSettings> {
        crate::settings::load().ok().map(|s| s.share)
    }
}
