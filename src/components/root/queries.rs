use std::{collections::BTreeSet, fs};

use super::{
    install::plan,
    storage::{read_lock, read_registry},
    types::{CatalogItem, EntryState, Env, ItemStatus, Lock, Res},
    validation::{safe_rel, sha256_hex},
};
use crate::profile::{CatalogAccess, MachineProfile};

fn status_of(env: &Env, item: &CatalogItem, lock: &Lock) -> (ItemStatus, Option<String>) {
    let Some(entry) = lock.items.get(&item.id) else {
        return (ItemStatus::Available, None);
    };
    let current = item.files.iter().all(|f| {
        safe_rel(&f.target)
            .ok()
            .and_then(|t| fs::read(env.claude_dir.join(t)).ok())
            .is_some_and(|b| sha256_hex(&b) == f.sha256)
    });
    let status = if current {
        ItemStatus::Installed
    } else {
        ItemStatus::Outdated
    };
    (status, Some(entry.version.clone()))
}

/// The ids a profile-limited machine may touch: its departments' packs and everything they need.
/// `None` means the profile sees the whole catalog.
///
/// # Errors
/// When the registry is missing or unreadable.
pub fn allowed_ids(env: &Env, profile: &MachineProfile) -> Res<Option<BTreeSet<String>>> {
    if profile.access.catalog == CatalogAccess::All {
        return Ok(None);
    }
    let items = read_registry(env)?;
    let mut allowed = BTreeSet::new();
    for dept in &profile.departments {
        let id = format!("pack:{}", dept.name);
        if items.iter().any(|i| i.id == id) {
            allowed.extend(plan(&items, &id)?);
        }
    }
    for id in &profile.hidden {
        allowed.remove(id);
    }
    Ok(Some(allowed))
}

/// Every registry item with its status here.
///
/// # Errors
/// When the registry is missing or unreadable.
pub fn list_items(env: &Env) -> Res<Vec<CatalogItem>> {
    list_items_scoped(env, None)
}

/// [`list_items`], limited to `allowed` when it is `Some`.
///
/// # Errors
/// When the registry is missing or unreadable.
pub fn list_items_scoped(env: &Env, allowed: Option<&BTreeSet<String>>) -> Res<Vec<CatalogItem>> {
    let lock = read_lock(env);
    let mut items = read_registry(env)?;
    if let Some(allowed) = allowed {
        items.retain(|i| allowed.contains(&i.id));
    }
    for item in &mut items {
        let (status, installed_version) = status_of(env, item, &lock);
        item.status = status;
        item.installed_version = installed_version;
    }
    Ok(items)
}

/// A registry file's state on disk: how many of an item's files exist and how many match.
pub(super) fn file_state(env: &Env, item: &CatalogItem) -> EntryState {
    let (mut present, mut matching) = (0, 0);
    for f in &item.files {
        let bytes = safe_rel(&f.target)
            .ok()
            .and_then(|t| fs::read(env.claude_dir.join(t)).ok());
        if let Some(bytes) = bytes {
            present += 1;
            if sha256_hex(&bytes) == f.sha256 {
                matching += 1;
            }
        }
    }
    if present == 0 {
        EntryState::Available
    } else if matching == item.files.len() {
        EntryState::Installed
    } else {
        EntryState::Outdated
    }
}
