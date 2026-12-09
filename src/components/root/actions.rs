use std::{collections::BTreeSet, sync::Mutex};

use tauri::{Runtime, ipc::Invoke};

use super::{
    install::{install_item_scoped, uninstall_item_scoped},
    queries::{allowed_ids, list_items_scoped},
    scan::tree_entries_scoped,
    toggle::{disable_item_scoped, enable_item_scoped},
    types::{CatalogError, CatalogItem, Entry, Env, Res},
};

/// Installs and uninstalls rewrite the lockfile: one at a time.
static WRITE: Mutex<()> = Mutex::new(());

async fn blocking<T: Send + 'static>(f: impl FnOnce(&Env) -> Res<T> + Send + 'static) -> Res<T> {
    tokio::task::spawn_blocking(move || {
        let _guard = WRITE
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        f(&Env::from_process())
    })
    .await
    .map_err(|e| CatalogError::Io(e.to_string()))?
}

/// This machine's allowed ids from its profile; `None` when the catalog is unrestricted.
fn scope(env: &Env) -> Res<Option<BTreeSet<String>>> {
    let resolved = crate::profile::current().map_err(|e| CatalogError::Profile(e.to_string()))?;
    allowed_ids(env, &resolved.profile)
}

/// `list` — the registry with each item's status on this computer, limited to the profile.
#[tauri::command]
async fn list() -> Res<Vec<CatalogItem>> {
    blocking(|env| list_items_scoped(env, scope(env)?.as_ref())).await
}

/// `install` — an item and its dependencies; returns the ids written. Refuses anything
/// outside the profile.
#[tauri::command]
async fn install(name: String) -> Res<Vec<String>> {
    blocking(move |env| install_item_scoped(env, &name, scope(env)?.as_ref())).await
}

/// `uninstall` — only the files this catalog installed for the item.
#[tauri::command]
async fn uninstall(name: String) -> Res<()> {
    blocking(move |env| uninstall_item_scoped(env, &name, scope(env)?.as_ref())).await
}

/// `tree` — the real `~/.claude` (skills, agents, rules, hooks, packs) merged with the registry,
/// limited to the profile for kun's units.
#[tauri::command]
async fn tree() -> Res<Vec<Entry>> {
    blocking(|env| tree_entries_scoped(env, scope(env)?.as_ref())).await
}

/// `disable` — moves a skill, agent or rule aside without deleting it.
#[tauri::command]
async fn disable(id: String) -> Res<()> {
    blocking(move |env| disable_item_scoped(env, &id, scope(env)?.as_ref())).await
}

/// `enable` — moves a disabled skill, agent or rule back.
#[tauri::command]
async fn enable(id: String) -> Res<()> {
    blocking(move |env| enable_item_scoped(env, &id, scope(env)?.as_ref())).await
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![list, install, uninstall, tree, disable, enable]
}
