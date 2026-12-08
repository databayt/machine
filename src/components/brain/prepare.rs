use std::{fs, path::PathBuf, time::Duration};

use super::{
    config::START_WAIT,
    env::{apply_fcc_env, fcc_env_path, route_env},
    providers,
    queries::read_key,
    supervise::{SUPERVISOR, SuperviseError},
    types::{Brain, BrainError, Proxy},
};
use crate::{
    driver::{find_binary, search_dirs},
    profile::{self, Resolved, SecretStore},
};

/// Brings `OmniRoute` up when nothing answers. kun's service script wins when it is there: it binds
/// loopback, requires an API key and keeps its secrets (a bare `omniroute serve` outside
/// `~/.omniroute` binds 0.0.0.0 with no key), and the service is adopted, never stopped by the app.
/// Without the script the app starts `omniroute` itself, from `~/.omniroute`, and owns that child.
fn ensure_omniroute() -> Result<(), BrainError> {
    let proxy = Proxy::OmniRoute;
    let err = |detail: String| BrainError::Proxy { title: proxy.title(), detail };
    let probe = proxy.spec(PathBuf::new());
    if probe.is_up(Duration::from_millis(400)) {
        return Ok(());
    }
    let kun = crate::engine::kun_dir();
    if providers::scripts_present(&kun) {
        providers::install_gateway(&providers::KunRunner { kun }).map_err(err)?;
        let deadline = std::time::Instant::now() + START_WAIT;
        while !probe.is_up(Duration::from_millis(400)) {
            if std::time::Instant::now() >= deadline {
                return Err(err("it did not answer after install".to_owned()));
            }
            std::thread::sleep(Duration::from_millis(300));
        }
        return Ok(());
    }
    let program = find_binary(proxy.binary(), &search_dirs()).ok_or(BrainError::NotInstalled(proxy.title()))?;
    if let Some(dir) = proxy.cwd() {
        fs::create_dir_all(dir)?;
    }
    SUPERVISOR
        .ensure(&proxy.spec(program), START_WAIT)
        .map(|_| ())
        .map_err(|e: SuperviseError| err(e.to_string()))
}

/// Makes a free route ready for a run and returns its environment additions: checks the proxy is
/// installed and the key saved, points Free Claude Code at the route, and starts or adopts the
/// proxy. Blocking (up to about 20 s when the proxy has to start, longer when kun's service is
/// installed). Claude returns nothing.
///
/// # Errors
/// One clear [`BrainError`] naming the missing step.
pub fn prepare(
    brain: Brain,
    resolved: &Resolved,
    store: &impl SecretStore,
) -> Result<Vec<(String, String)>, BrainError> {
    let (Some(proxy), Some(name)) = (brain.proxy(), brain.secret_name()) else {
        return Ok(Vec::new());
    };
    if proxy == Proxy::OmniRoute {
        let key = read_key(store, resolved, name)?.ok_or(BrainError::NoKey(brain.label()))?;
        ensure_omniroute()?;
        return Ok(route_env(brain, Some(key.as_str())));
    }
    let program = find_binary(proxy.binary(), &search_dirs()).ok_or(BrainError::NotInstalled(proxy.title()))?;
    let key = profile::read_secret(store, resolved, name)?.ok_or(BrainError::NoKey(brain.label()))?;
    if apply_fcc_env(&fcc_env_path()?, brain, &key)? {
        // A server we started read the old file: restart it. (One we merely adopted is left alone.)
        SUPERVISOR.stop(proxy.name());
    }
    SUPERVISOR
        .ensure(&proxy.spec(program), START_WAIT)
        .map_err(|e: SuperviseError| BrainError::Proxy { title: proxy.title(), detail: e.to_string() })?;
    Ok(route_env(brain, None))
}
