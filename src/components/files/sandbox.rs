use std::{
    fs,
    path::{Component, Path, PathBuf},
};

use super::types::FilesError;

pub(super) fn io_err(path: &Path) -> impl Fn(std::io::Error) -> FilesError + '_ {
    move |e| match e.kind() {
        std::io::ErrorKind::NotFound => FilesError::NotFound(path.display().to_string()),
        _ => FilesError::Io(format!("{}: {e}", path.display())),
    }
}

/// The roots (`.claude`, `repos`, `notes`), canonical, that exist.
pub(super) fn roots_now() -> Vec<(String, PathBuf)> {
    let mut out = Vec::new();
    if let Some(home) = dirs::home_dir() {
        out.push((".claude".to_owned(), home.join(".claude")));
    }
    if let Ok(repos) = crate::repos::repos_root() {
        out.push(("repos".to_owned(), repos));
    }
    // Creates the folder on first use, so canonicalize below finds it.
    if let Ok(notes) = crate::notes::notes_dir() {
        out.push(("notes".to_owned(), notes));
    }
    out.into_iter()
        .filter_map(|(n, p)| fs::canonicalize(&p).ok().map(|c| (n, c)))
        .collect()
}

/// `path` without the `\\?\` prefix Windows adds when it canonicalizes. Every canonical path that leaves Rust goes
/// through here: with the prefix, Windows takes a `/` as part of a name, so a path the page or an agent adds to breaks.
#[must_use]
pub(crate) fn plain(path: &Path) -> PathBuf {
    let text = path.to_string_lossy();
    if let Some(share) = text.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{share}"));
    }
    match text.strip_prefix(r"\\?\") {
        // Only a drive path has a plain form; a volume id (`\\?\Volume{…}`) does not.
        Some(rest) if rest.as_bytes().get(1) == Some(&b':') => PathBuf::from(rest),
        _ => path.to_path_buf(),
    }
}

/// `path` canonicalized, if it has no `..` and ends up under one of `roots` (themselves canonical).
pub(super) fn resolve(roots: &[PathBuf], path: &str) -> Result<PathBuf, FilesError> {
    let raw = Path::new(path);
    // Split on both separators too: a Windows verbatim path (`\\?\D:\…`) does not parse `/` or `..`.
    let dotdot = path.split(['/', '\\']).any(|seg| seg == "..");
    if dotdot || !raw.is_absolute() || raw.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err(FilesError::Outside(path.to_owned()));
    }
    let real = fs::canonicalize(raw).map_err(io_err(raw))?;
    if roots.iter().any(|r| real.starts_with(r)) {
        Ok(real)
    } else {
        Err(FilesError::Outside(path.to_owned()))
    }
}

pub(super) fn sandbox() -> Vec<PathBuf> {
    roots_now().into_iter().map(|(_, p)| p).collect()
}
