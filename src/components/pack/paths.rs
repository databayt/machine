use std::{fs, io, path::{Path, PathBuf}};

use super::types::{PackError, PackMeta};

pub(super) fn io_err(path: &Path) -> impl FnOnce(io::Error) -> PackError + '_ {
    move |e| PackError::Io(path.display().to_string(), e)
}

/// A department or skill name: lowercase-ish, no separators, no dots at the start.
#[must_use]
pub fn valid_name(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && !s.starts_with(['.', '-'])
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        && !s.contains("..")
}

/// Where the departments are read from: the person's own space while it is on (`crate::space`), else kun's checkout
/// (`KUN_DIR`, else `~/kun`). kun's scripts and tools are found with [`crate::engine::kun_dir`], which a space never changes.
///
/// # Errors
/// When there is no home folder and no override.
pub fn kun_dir() -> Result<PathBuf, PackError> {
    if let Some(own) = crate::space::root() {
        return Ok(own);
    }
    match std::env::var_os("KUN_DIR") {
        Some(p) if !p.is_empty() => Ok(PathBuf::from(p)),
        _ => dirs::home_dir()
            .map(|h| h.join("kun"))
            .ok_or(PackError::NoHome),
    }
}

/// machine's own folder: `KUN_HOME` (else `~/.kun`) + `/machine`.
///
/// # Errors
/// When there is no home folder and no override.
pub fn machine_dir() -> Result<PathBuf, PackError> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Ok(PathBuf::from(p).join("machine")),
        _ => dirs::home_dir()
            .map(|h| h.join(".kun/machine"))
            .ok_or(PackError::NoHome),
    }
}

pub(super) fn write_if_changed(path: &Path, content: &str) -> Result<(), PackError> {
    if fs::read_to_string(path).is_ok_and(|old| old == content) {
        return Ok(());
    }
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, content).map_err(io_err(&tmp))?;
    fs::rename(&tmp, path).map_err(io_err(path))
}

/// Expands a leading `~/`; anything else must already be absolute.
fn expand_home(raw: &str, home: &Path) -> Option<PathBuf> {
    let raw = raw.trim();
    let path = match raw.strip_prefix("~/") {
        Some(rest) if !rest.trim_matches('/').is_empty() => home.join(rest),
        Some(_) => return None,
        None => PathBuf::from(raw),
    };
    let clean = path.is_absolute()
        && !path
            .components()
            .any(|c| matches!(c, std::path::Component::ParentDir));
    clean.then_some(path)
}

/// One pack folder, validated against `home`: absolute, no `..`, symlink-resolved and strictly
/// under `home`. A missing folder is created only when its parent already exists under `home`.
fn resolve_dir(raw: &str, home: &Path) -> Option<PathBuf> {
    let path = expand_home(raw, home)?;
    let under = |p: &Path| p != home && p.starts_with(home);
    if let Ok(real) = path.canonicalize() {
        return (under(&real) && real.is_dir()).then_some(real);
    }
    let parent = path.parent()?.canonicalize().ok()?;
    if !(parent == home || under(&parent)) {
        return None;
    }
    fs::create_dir_all(&path).ok()?;
    let real = path.canonicalize().ok()?;
    under(&real).then_some(real)
}

/// The pack's extra folders resolved under `home` (canonical). Bad entries are skipped with a warning.
#[must_use]
pub fn pack_dirs_in(meta: &PackMeta, home: &Path) -> Vec<PathBuf> {
    let Ok(home) = home.canonicalize() else {
        return Vec::new();
    };
    let mut out: Vec<PathBuf> = Vec::new();
    for raw in &meta.dirs {
        match resolve_dir(raw, &home) {
            Some(dir) if !out.contains(&dir) => out.push(dir),
            Some(_) => {}
            None => tracing::warn!("pack dir `{raw}` skipped: not a folder under the home folder"),
        }
    }
    out
}

/// [`pack_dirs_in`] for the real home folder.
#[must_use]
pub fn pack_dirs(meta: &PackMeta) -> Vec<PathBuf> {
    dirs::home_dir().map_or_else(Vec::new, |h| pack_dirs_in(meta, &h))
}

/// The base folder for profile workspaces: `KUN_HOME/Kun` when `KUN_HOME` is set, else `~/Kun`.
///
/// # Errors
/// When there is no home folder and no override.
pub fn workspace_root() -> Result<PathBuf, PackError> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Ok(PathBuf::from(p).join("Kun")),
        _ => dirs::home_dir()
            .map(|h| h.join("Kun"))
            .ok_or(PackError::NoHome),
    }
}
