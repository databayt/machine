use std::{io, path::PathBuf, time::Duration};

use tauri::{Runtime, ipc::Invoke};

use super::{
    fallback::fallback_get,
    ladder::{RungView, rung_view, rungs_now},
    pool, providers,
    providers::{ProvidersView, TestResult},
    queries::{apply, view},
    types::{Brain, BrainError, BrainView, Proxy},
};
use crate::{
    driver::{find_binary, search_dirs},
    profile::OsStore,
};

/// `brain_fallback_state` — the free route `session` fell back to because Claude was unavailable,
/// or null when it is on its chosen route. The model chip shows "(fallback)" from this.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)] // a Tauri command takes owned arguments
fn brain_fallback_state(session: String) -> Option<Brain> {
    fallback_get(&session)
}

/// `brain_status` — the saved route and where each one stands (installed, key, proxy, model).
#[tauri::command]
async fn brain_status() -> Result<BrainView, BrainError> {
    tokio::task::spawn_blocking(|| view(&OsStore))
        .await
        .map_err(|e| BrainError::Io(io::Error::other(e.to_string())))?
}

/// `brain_apply` — makes `route` the model for runs, after checking it is installed and has its key.
#[tauri::command]
async fn brain_apply(route: Brain) -> Result<BrainView, BrainError> {
    tokio::task::spawn_blocking(move || apply(route, &OsStore))
        .await
        .map_err(|e| BrainError::Io(io::Error::other(e.to_string())))?
}

/// Runs blocking work off the async runtime.
async fn blocking<T: Send + 'static>(job: impl FnOnce() -> Result<T, BrainError> + Send + 'static) -> Result<T, BrainError> {
    tokio::task::spawn_blocking(job)
        .await
        .map_err(|e| BrainError::Io(io::Error::other(e.to_string())))?
}

fn pool_err(e: String) -> BrainError {
    BrainError::Pool(e)
}

fn gateway_answers() -> bool {
    Proxy::OmniRoute.spec(PathBuf::new()).is_up(Duration::from_millis(300))
}

/// The Providers screen: kun's catalog merged with its ledger, plus what answers on the gateway now.
fn providers_now() -> ProvidersView {
    let kun = crate::engine::kun_dir();
    let loaded = pool::load_harvest(&pool::harvest_path());
    let scripts = providers::scripts_present(&kun) && find_binary("node", &search_dirs()).is_some();
    match pool::load_catalog(&kun) {
        Ok(catalog) => providers::build_view(&catalog, loaded.as_ref().map(|(h, _)| h), loaded.as_ref().and_then(|(_, a)| *a), gateway_answers(), scripts),
        Err(e) => ProvidersView { error: Some(e), ..providers::build_view(&[], None, None, gateway_answers(), scripts) },
    }
}

/// `providers_status` — every provider in kun's catalog with what the ledger knows of it.
#[tauri::command]
async fn providers_status() -> Result<ProvidersView, BrainError> {
    blocking(|| Ok(providers_now())).await
}

/// `providers_save` — stores a pasted key (and account id) in the credential store, connects the
/// provider to the gateway, rebuilds the combos and refreshes the ledger. The key never comes back.
#[tauri::command]
async fn providers_save(id: String, key: String, account: Option<String>) -> Result<ProvidersView, BrainError> {
    blocking(move || {
        let kun = crate::engine::kun_dir();
        let catalog = pool::load_catalog(&kun).map_err(pool_err)?;
        providers::save(&OsStore, &providers::KunRunner { kun }, &catalog, &id, &key, account.as_deref()).map_err(pool_err)?;
        Ok(providers_now())
    })
    .await
}

/// Stores a key a sign-in page handed to the app for a pool provider (the same path as `providers_save`:
/// credential store, gateway, combos, ledger). The key is never returned and never part of an error.
///
/// # Errors
/// The provider is not in kun's catalog, or one step of saving it failed, in one line.
pub async fn save_provider_key(id: String, key: String) -> Result<(), String> {
    blocking(move || {
        let kun = crate::engine::kun_dir();
        let catalog = pool::load_catalog(&kun).map_err(pool_err)?;
        providers::save(&OsStore, &providers::KunRunner { kun }, &catalog, &id, &key, None).map_err(pool_err)
    })
    .await
    .map_err(|e| e.to_string())
}

/// `providers_test` — one upstream test of a connected provider: ok and its latency.
#[tauri::command]
async fn providers_test(id: String) -> Result<TestResult, BrainError> {
    blocking(move || {
        let loaded = pool::load_harvest(&pool::harvest_path());
        providers::test(&providers::KunRunner { kun: crate::engine::kun_dir() }, loaded.as_ref().map(|(h, _)| h), &id).map_err(pool_err)
    })
    .await
}

/// `providers_open` — opens a provider's sign-up page (the address comes from kun's catalog, never from JS).
#[tauri::command]
async fn providers_open(id: String) -> Result<(), BrainError> {
    blocking(move || {
        let catalog = pool::load_catalog(&crate::engine::kun_dir()).map_err(pool_err)?;
        let url = catalog.iter().find(|p| p.id == id).and_then(|p| p.signup.clone()).ok_or_else(|| pool_err("that provider has no sign-up page".to_owned()))?;
        providers::open_url(&url).map_err(pool_err)
    })
    .await
}

/// `providers_setup` — the gateway service, every enabled provider with a key, the combos, the ledger.
#[tauri::command]
async fn providers_setup() -> Result<ProvidersView, BrainError> {
    blocking(|| {
        providers::setup(&providers::KunRunner { kun: crate::engine::kun_dir() }).map_err(pool_err)?;
        Ok(providers_now())
    })
    .await
}

/// `brain_mint_key` — creates the gateway key `OmniRoute` runs need (`omni.mjs mint-key`), then
/// returns the refreshed Model page.
#[tauri::command]
async fn brain_mint_key() -> Result<BrainView, BrainError> {
    blocking(|| {
        providers::mint_key(&providers::KunRunner { kun: crate::engine::kun_dir() }, gateway_answers()).map_err(pool_err)?;
        view(&OsStore)
    })
    .await
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        brain_status,
        brain_apply,
        brain_fallback_state,
        brain_mint_key,
        brain_ladder,
        providers_status,
        providers_save,
        providers_test,
        providers_open,
        providers_setup
    ]
}

/// `brain_ladder` — the brains this computer would try for a heal or an install repair, in order. Empty
/// means the scripts alone.
#[tauri::command]
async fn brain_ladder() -> Vec<RungView> {
    rungs_now().await.iter().filter_map(rung_view).collect()
}
