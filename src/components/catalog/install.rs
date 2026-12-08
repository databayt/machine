use std::{collections::BTreeSet, fs, path::PathBuf};

use super::{
    queries::list_items,
    storage::{
        atomic_write, delete_held, mark_removed, read_disabled, read_lock, registry_or_empty,
        settle_store_after_install, write_disabled, write_lock,
    },
    types::{CatalogError, CatalogItem, Env, Installed, ItemStatus, Lock, Res},
    validation::{Kind, ensure_within, parse_id, safe_rel, sha256_hex, validate_name},
};

/// `id` and everything it needs, dependencies first.
pub(super) fn plan(items: &[CatalogItem], id: &str) -> Res<Vec<String>> {
    fn visit(
        items: &[CatalogItem],
        id: &str,
        seen: &mut Vec<String>,
        order: &mut Vec<String>,
    ) -> Res<()> {
        if seen.iter().any(|s| s == id) {
            return Ok(()); // already planned, or a cycle: either way do not recurse again
        }
        seen.push(id.to_string());
        let item = items
            .iter()
            .find(|i| i.id == id)
            .ok_or_else(|| CatalogError::UnknownItem(id.to_string()))?;
        for dep in &item.dependencies {
            visit(items, dep, seen, order)?;
        }
        order.push(id.to_string());
        Ok(())
    }
    let mut order = Vec::new();
    visit(items, id, &mut Vec::new(), &mut order)?;
    Ok(order)
}

/// Is `target` still claimed by an installed item other than `except`?
fn owned_elsewhere(lock: &Lock, except: &str, target: &str) -> bool {
    lock.items
        .iter()
        .any(|(id, e)| id != except && e.files.iter().any(|f| f == target))
}

fn install_one(env: &Env, item: &CatalogItem, lock: &mut Lock) -> Res<()> {
    // Resolve and check everything before writing anything.
    let mut staged: Vec<(PathBuf, Vec<u8>, PathBuf, String)> = Vec::new();
    for f in &item.files {
        let src = env.kun_dir.join(safe_rel(&f.path)?);
        let dest = env.claude_dir.join(safe_rel(&f.target)?);
        ensure_within(&env.claude_dir, &dest)?;
        let bytes = fs::read(&src).map_err(|_| CatalogError::Stale(f.path.clone()))?;
        if sha256_hex(&bytes) != f.sha256 {
            return Err(CatalogError::Stale(f.path.clone()));
        }
        staged.push((src, bytes, dest, f.target.clone()));
    }
    for (src, bytes, dest, _) in &staged {
        atomic_write(dest, bytes, Some(src))?;
    }
    // Files an older version put down that this version no longer has.
    let new_targets: Vec<String> = staged.iter().map(|s| s.3.clone()).collect();
    if let Some(old) = lock.items.get(&item.id).cloned() {
        for t in old.files.iter().filter(|t| !new_targets.contains(t)) {
            if !owned_elsewhere(lock, &item.id, t) {
                remove_target(env, t);
            }
        }
    }
    lock.items.insert(
        item.id.clone(),
        Installed {
            version: item.version.clone(),
            files: new_targets,
            dependencies: item.dependencies.clone(),
        },
    );
    write_lock(env, lock)
}

/// Remove one recorded file, then any now-empty directories above it (never `~/.claude` itself).
fn remove_target(env: &Env, target: &str) {
    let Ok(rel) = safe_rel(target) else { return };
    let path = env.claude_dir.join(rel);
    if fs::remove_file(&path).is_err() {
        return;
    }
    let mut dir = path.parent();
    while let Some(d) = dir {
        if d == env.claude_dir || fs::remove_dir(d).is_err() {
            break; // remove_dir only succeeds on an empty directory
        }
        dir = d.parent();
    }
}

/// Install `name` and its dependencies. Returns the ids written, dependencies first.
///
/// # Errors
/// On an invalid or unknown name, a stale registry, a path that would leave `~/.claude`, or I/O.
pub fn install_item(env: &Env, name: &str) -> Res<Vec<String>> {
    install_item_scoped(env, name, None)
}

/// [`install_item`], refusing `name` when `allowed` is `Some` and does not list it. Dependencies
/// of an allowed item are allowed by construction ([`allowed_ids`]).
///
/// # Errors
/// As [`install_item`], plus [`CatalogError::OutsideProfile`].
pub fn install_item_scoped(
    env: &Env,
    name: &str,
    allowed: Option<&BTreeSet<String>>,
) -> Res<Vec<String>> {
    validate_name(name)?;
    if allowed.is_some_and(|a| !a.contains(name)) {
        return Err(CatalogError::OutsideProfile(name.to_string()));
    }
    let items = list_items(env)?;
    let order = plan(&items, name)?;
    let mut lock = read_lock(env);
    let mut done = Vec::new();
    for id in order {
        // A dependency the profile hides (a pack's Mac-only lane) is skipped, never installed.
        if allowed.is_some_and(|a| !a.contains(&id)) {
            continue;
        }
        let item = items
            .iter()
            .find(|i| i.id == id)
            .ok_or_else(|| CatalogError::UnknownItem(id.clone()))?;
        // The asked-for item is always (re)written; dependencies only when not current.
        if id != name && item.status == ItemStatus::Installed {
            continue;
        }
        install_one(env, item, &mut lock)?;
        settle_store_after_install(env, &id)?;
        done.push(id);
    }
    Ok(done)
}

/// Remove an item kun put on disk: the files the lockfile recorded for it, or, when the engine's
/// own installer shipped it, the files the registry lists; the held copy when it is disabled.
/// Either way it is noted as removed on purpose.
///
/// # Errors
/// On an invalid or unknown name, when another installed item depends on it, or
/// [`CatalogError::Personal`] for what a person made: the app never deletes that.
pub fn uninstall_item(env: &Env, name: &str) -> Res<()> {
    uninstall_item_scoped(env, name, None)
}

/// [`uninstall_item`], refusing `name` when `allowed` is `Some` and does not list it.
///
/// # Errors
/// As [`uninstall_item`], plus [`CatalogError::OutsideProfile`].
pub fn uninstall_item_scoped(env: &Env, name: &str, allowed: Option<&BTreeSet<String>>) -> Res<()> {
    validate_name(name)?;
    if allowed.is_some_and(|a| !a.contains(name)) {
        return Err(CatalogError::OutsideProfile(name.to_string()));
    }
    let mut lock = read_lock(env);
    let mut record = read_disabled(env);
    let held = record.disabled.contains_key(name);
    if let Some(entry) = lock.items.get(name).cloned() {
        check_in_use(&lock, name)?;
        lock.items.remove(name);
        for t in &entry.files {
            if !owned_elsewhere(&lock, name, t) {
                remove_target(env, t);
            }
        }
        write_lock(env, &lock)?;
    } else {
        // Not in this app's lockfile: the engine's own installer may have shipped it.
        let registry = registry_or_empty(env)?;
        let Some(item) = registry.iter().find(|i| i.id == name) else {
            let made_here = held
                || parse_id(name).is_some_and(|(kind, n)| {
                    safe_rel(&kind.unit(n))
                        .is_ok_and(|rel| fs::symlink_metadata(env.claude_dir.join(rel)).is_ok())
                });
            return Err(if made_here {
                CatalogError::Personal(name.to_owned())
            } else {
                CatalogError::UnknownItem(name.to_owned())
            });
        };
        if parse_id(name).is_some_and(|(kind, _)| kind == Kind::Hook) {
            return Err(CatalogError::Conflict(format!(
                "{name} is wired from the engine's settings; removing the file would break every event"
            )));
        }
        let on_disk = item.files.iter().any(|f| {
            safe_rel(&f.target).is_ok_and(|t| fs::symlink_metadata(env.claude_dir.join(t)).is_ok())
        });
        if !on_disk && !held {
            return Err(CatalogError::UnknownItem(name.to_owned()));
        }
        check_in_use(&lock, name)?;
        for f in &item.files {
            if !owned_elsewhere(&lock, name, &f.target) {
                remove_target(env, &f.target);
            }
        }
    }
    delete_held(env, name, &mut record)?;
    mark_removed(&mut record, name);
    write_disabled(env, &record)
}

/// Refuses to remove `name` while another installed item needs it.
fn check_in_use(lock: &Lock, name: &str) -> Res<()> {
    match lock
        .items
        .iter()
        .find(|(id, e)| id.as_str() != name && e.dependencies.iter().any(|d| d == name))
    {
        Some((other, _)) => Err(CatalogError::InUse(name.to_owned(), other.clone())),
        None => Ok(()),
    }
}
