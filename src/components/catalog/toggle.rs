use std::{collections::BTreeSet, fs, path::PathBuf};

use super::{
    storage::{now_secs, read_disabled, write_disabled},
    types::{CatalogError, Env, Held, Res},
    validation::{check_scope, ensure_within, parse_id, safe_rel, validate_name},
};

/// What `disable` and `enable` share: a valid id of a kind that may be toggled, inside the
/// profile, and its path under `~/.claude`.
fn toggle_target(
    env: &Env,
    id: &str,
    allowed: Option<&BTreeSet<String>>,
) -> Res<(String, PathBuf)> {
    validate_name(id)?;
    let (kind, name) = parse_id(id).ok_or_else(|| CatalogError::UnknownItem(id.to_owned()))?;
    if !kind.toggleable() || validate_name(name).is_err() {
        return Err(CatalogError::NotToggleable(id.to_owned()));
    }
    check_scope(env, id, allowed)?;
    let unit = kind.unit(name);
    let rel = safe_rel(&unit)?;
    Ok((unit, rel))
}

/// Moves a skill, agent or rule out of `~/.claude` into the disabled store, keeping it.
///
/// # Errors
/// [`CatalogError::NotToggleable`] for hooks, packs and bad names; `Unsafe` for a symlinked unit;
/// `UnknownItem` when it is not on disk; `Conflict` when the store already holds it; or I/O.
pub fn disable_item(env: &Env, id: &str) -> Res<()> {
    disable_item_scoped(env, id, None)
}

/// [`disable_item`], refusing a registry-backed `id` the profile does not list.
///
/// # Errors
/// As [`disable_item`], plus [`CatalogError::OutsideProfile`].
pub fn disable_item_scoped(env: &Env, id: &str, allowed: Option<&BTreeSet<String>>) -> Res<()> {
    let (unit, rel) = toggle_target(env, id, allowed)?;
    let mut record = read_disabled(env);
    if record.disabled.contains_key(id) {
        return Err(CatalogError::Conflict(format!("{id} is already disabled")));
    }
    let src = env.claude_dir.join(&rel);
    match fs::symlink_metadata(&src) {
        Err(_) => return Err(CatalogError::UnknownItem(id.to_owned())),
        Ok(meta) if meta.file_type().is_symlink() => return Err(CatalogError::Unsafe(unit)),
        Ok(_) => {}
    }
    ensure_within(&env.claude_dir, &src)?;
    let store = env.store_dir();
    let dest = store.join(&rel);
    ensure_within(&store, &dest)?;
    if fs::symlink_metadata(&dest).is_ok() {
        return Err(CatalogError::Conflict(format!(
            "the disabled store already holds {unit}"
        )));
    }
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&src, &dest)?;
    record.disabled.insert(
        id.to_owned(),
        Held {
            files: vec![unit],
            at: now_secs(),
        },
    );
    if let Err(e) = write_disabled(env, &record) {
        let _ = fs::rename(&dest, &src); // keep the record and the disk telling the same story
        return Err(e);
    }
    Ok(())
}

/// Moves a disabled unit back into `~/.claude`.
///
/// # Errors
/// [`CatalogError::NotToggleable`] for hooks, packs and bad names; `UnknownItem` when the store
/// holds nothing for it; `Conflict` when something already sits at the destination; or I/O.
pub fn enable_item(env: &Env, id: &str) -> Res<()> {
    enable_item_scoped(env, id, None)
}

/// [`enable_item`], refusing a registry-backed `id` the profile does not list.
///
/// # Errors
/// As [`enable_item`], plus [`CatalogError::OutsideProfile`].
pub fn enable_item_scoped(env: &Env, id: &str, allowed: Option<&BTreeSet<String>>) -> Res<()> {
    let (unit, rel) = toggle_target(env, id, allowed)?;
    let mut record = read_disabled(env);
    if !record.disabled.contains_key(id) {
        return Err(CatalogError::UnknownItem(id.to_owned()));
    }
    let store = env.store_dir();
    let src = store.join(&rel);
    ensure_within(&store, &src)?;
    match fs::symlink_metadata(&src) {
        Err(_) => return Err(CatalogError::UnknownItem(id.to_owned())),
        Ok(meta) if meta.file_type().is_symlink() => return Err(CatalogError::Unsafe(unit)),
        Ok(_) => {}
    }
    let dest = env.claude_dir.join(&rel);
    ensure_within(&env.claude_dir, &dest)?;
    if fs::symlink_metadata(&dest).is_ok() {
        return Err(CatalogError::Conflict(format!(
            "{unit} already exists in ~/.claude"
        )));
    }
    if let Some(parent) = dest.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&src, &dest)?;
    record.disabled.remove(id);
    if let Err(e) = write_disabled(env, &record) {
        let _ = fs::rename(&dest, &src);
        return Err(e);
    }
    Ok(())
}
