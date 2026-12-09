use std::{path::PathBuf, time::Duration};

use super::{
    env::apply_fcc_env,
    env::fcc_env_path,
    supervise::SUPERVISOR,
    types::{Brain, BrainError, BrainView, Proxy, RouteStatus},
};
use crate::{
    driver::{find_binary, search_dirs},
    profile::{self, ProfileError, Resolved, SecretStore},
    settings,
};

/// The key of a route. Machine stores it under the profile's own name; kun's scripts (`omni.mjs
/// mint-key`, a key pasted in Providers) store the bare name, so that one counts too.
pub(super) fn read_key(store: &impl SecretStore, resolved: &Resolved, name: &str) -> Result<Option<String>, ProfileError> {
    if let Some(v) = profile::read_secret(store, resolved, name)? {
        return Ok(Some(v));
    }
    Ok(store.get(name).map_err(ProfileError::Store)?.filter(|v| !v.trim().is_empty()))
}

/// Whether a route's key is saved, under either name. Never returns the value.
pub(super) fn key_present(store: &impl SecretStore, resolved: &Resolved, name: &str) -> bool {
    profile::secret_present(store, resolved, name).unwrap_or(false) || store.get(name).ok().flatten().is_some_and(|v| !v.trim().is_empty())
}

/// Where each route stands. Blocking (filesystem, keychain, a few loopback probes).
///
/// # Errors
/// When the profile or settings cannot be read.
pub fn view(store: &impl SecretStore) -> Result<BrainView, BrainError> {
    let resolved = profile::current()?;
    let current = settings::load()?.brain;
    let dirs = search_dirs();
    let probe = Duration::from_millis(300);
    let routes = Brain::ALL
        .into_iter()
        .map(|route| {
            let proxy = route.proxy();
            let installed = match proxy {
                Some(p) => find_binary(p.binary(), &dirs).is_some(),
                None => find_binary("claude", &dirs).is_some(),
            };
            let key_set = match route.secret_name() {
                Some(n) => key_present(store, &resolved, n),
                None => true,
            };
            let proxy_up = proxy.is_none_or(|p| p.spec(PathBuf::new()).is_up(probe));
            RouteStatus { route, installed, key_set, proxy_up, model: route.model().to_owned() }
        })
        .collect();
    Ok(BrainView { current, routes })
}

/// Saves the choice. A free route must be installed and have its key first; Free Claude Code's
/// `~/.fcc/.env` is pointed at it right away. The proxy itself starts with the next run.
///
/// # Errors
/// [`BrainError::NotInstalled`] / [`BrainError::NoKey`], or a file failure.
pub fn apply(route: Brain, store: &impl SecretStore) -> Result<BrainView, BrainError> {
    if let (Some(proxy), Some(name)) = (route.proxy(), route.secret_name()) {
        let resolved = profile::current()?;
        find_binary(proxy.binary(), &search_dirs()).ok_or(BrainError::NotInstalled(proxy.title()))?;
        let key = read_key(store, &resolved, name)?.ok_or(BrainError::NoKey(route.label()))?;
        if proxy == Proxy::Fcc && apply_fcc_env(&fcc_env_path()?, route, &key)? {
            SUPERVISOR.stop(proxy.name());
        }
    }
    let mut s = settings::load()?;
    s.brain = route;
    settings::save_in(&settings::machine_dir()?, s)?;
    view(store)
}
