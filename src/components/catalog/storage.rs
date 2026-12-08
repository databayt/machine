use std::{fs, io::Write as _, path::Path};

use super::{
    types::{CatalogError, CatalogItem, Disabled, Env, Lock, Registry, Res},
    validation::{ensure_within, parse_id, safe_rel},
};

pub(super) fn read_registry(env: &Env) -> Res<Vec<CatalogItem>> {
    let path = env.registry_path();
    let src = fs::read_to_string(&path)
        .map_err(|_| CatalogError::NoRegistry(path.display().to_string()))?;
    let reg: Registry =
        serde_json::from_str(&src).map_err(|e| CatalogError::Io(format!("registry: {e}")))?;
    Ok(reg.items)
}

pub(super) fn read_lock(env: &Env) -> Lock {
    fs::read_to_string(env.lock_path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

/// Write `bytes` to `dest` by temp file + rename in the same directory, never in place.
pub(super) fn atomic_write(dest: &Path, bytes: &[u8], mode_from: Option<&Path>) -> Res<()> {
    let dir = dest
        .parent()
        .ok_or_else(|| CatalogError::Unsafe(dest.display().to_string()))?;
    fs::create_dir_all(dir)?;
    let base = dest
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let tmp = dir.join(format!(".{base}.kun-tmp.{}", std::process::id()));
    let result = (|| -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        if let Some(src) = mode_from {
            fs::set_permissions(&tmp, fs::metadata(src)?.permissions())?;
        }
        fs::rename(&tmp, dest)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result.map_err(Into::into)
}

pub(super) fn write_lock(env: &Env, lock: &Lock) -> Res<()> {
    let body = serde_json::to_string_pretty(lock).map_err(|e| CatalogError::Io(e.to_string()))?;
    atomic_write(&env.lock_path(), format!("{body}\n").as_bytes(), None)
}

pub(super) fn read_disabled(env: &Env) -> Disabled {
    fs::read_to_string(env.disabled_path())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub(super) fn write_disabled(env: &Env, record: &Disabled) -> Res<()> {
    let body = serde_json::to_string_pretty(record).map_err(|e| CatalogError::Io(e.to_string()))?;
    atomic_write(&env.disabled_path(), format!("{body}\n").as_bytes(), None)
}

pub(super) fn now_secs() -> String {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
        .to_string()
}

/// Notes `id` as removed on purpose; true when that changed the record.
pub(super) fn mark_removed(record: &mut Disabled, id: &str) -> bool {
    if record.removed.iter().any(|r| r == id) {
        return false;
    }
    record.removed.push(id.to_owned());
    record.removed.sort();
    true
}

/// Deletes the unit the disabled store holds for `id` and forgets it; true when it held one.
pub(super) fn delete_held(env: &Env, id: &str, record: &mut Disabled) -> Res<bool> {
    if !record.disabled.contains_key(id) {
        return Ok(false);
    }
    if let Some((kind, name)) = parse_id(id) {
        let store = env.store_dir();
        let path = store.join(safe_rel(&kind.unit(name))?);
        ensure_within(&store, &path)?;
        match fs::symlink_metadata(&path) {
            Ok(meta) if meta.file_type().is_dir() => fs::remove_dir_all(&path)?,
            Ok(_) => fs::remove_file(&path)?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.into()),
        }
    }
    record.disabled.remove(id);
    Ok(true)
}

/// A fresh install replaces whatever the store held and ends any "removed on purpose".
pub(super) fn settle_store_after_install(env: &Env, id: &str) -> Res<()> {
    let mut record = read_disabled(env);
    let held = delete_held(env, id, &mut record)?;
    let was_removed = record.removed.iter().any(|r| r == id);
    record.removed.retain(|r| r != id);
    if held || was_removed {
        write_disabled(env, &record)?;
    }
    Ok(())
}

/// The registry, or nothing when kun has not built one here: the tree is about what is on disk.
pub(super) fn registry_or_empty(env: &Env) -> Res<Vec<CatalogItem>> {
    match read_registry(env) {
        Err(CatalogError::NoRegistry(_)) => Ok(Vec::new()),
        other => other,
    }
}
