//! files — a read-only window onto `~/.claude`, the repos root and the notes folder, for the Root tab's column view.
//!
//! The sandbox is the whole point: every path is rejected if it holds `..`, canonicalized (which
//! follows symlinks), and must then sit under one of the roots. A symlink that leaves the roots
//! is listed as `blocked` and can neither be opened nor read. Nothing here writes; `reveal` only
//! asks the OS file manager to show a path.

use std::{
    fs,
    io::Read as _,
    path::{Component, Path, PathBuf},
    process::Command,
    time::UNIX_EPOCH,
};

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use ts_rs::TS;

/// A text file up to this size is shown whole; a bigger one is "binary" (size + Open in Finder).
const MAX_TEXT: u64 = 1024 * 1024;
/// An image up to this size is sent as base64.
const MAX_IMAGE: u64 = 5 * 1024 * 1024;
/// A folder lists at most this many entries.
const MAX_ENTRIES: usize = 5000;

#[derive(Debug, thiserror::Error)]
pub enum FilesError {
    #[error("refused: {0} is outside ~/.claude and the repos folder")]
    Outside(String),
    #[error("not found: {0}")]
    NotFound(String),
    #[error("not a folder: {0}")]
    NotDir(String),
    #[error("not a file: {0}")]
    NotFile(String),
    #[error("{0}")]
    Io(String),
}

impl Serialize for FilesError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// A top-level folder of the column view.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "files/types.ts")]
pub struct Root {
    /// `.claude` or `repos`.
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "files/types.ts")]
pub enum EntryKind {
    Dir,
    File,
}

/// One row of a folder.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "files/types.ts")]
pub struct FileEntry {
    pub name: String,
    pub kind: EntryKind,
    #[ts(type = "number")]
    pub size: u64,
    /// Seconds since the epoch; 0 when unknown.
    #[ts(type = "number")]
    pub modified: u64,
    /// A symlink that leaves the sandbox: shown, never opened.
    pub blocked: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "files/types.ts")]
pub enum ContentKind {
    Text,
    Image,
    Binary,
}

/// What a file holds. `content` is the text, or the image as base64; empty for binary.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "files/types.ts")]
pub struct FileData {
    pub kind: ContentKind,
    pub content: String,
    /// `image/png`, … for images; empty otherwise.
    pub mime: String,
    #[ts(type = "number")]
    pub size: u64,
}

fn io_err(path: &Path) -> impl Fn(std::io::Error) -> FilesError + '_ {
    move |e| match e.kind() {
        std::io::ErrorKind::NotFound => FilesError::NotFound(path.display().to_string()),
        _ => FilesError::Io(format!("{}: {e}", path.display())),
    }
}

/// The roots (`.claude`, `repos`, `notes`), canonical, that exist.
fn roots_now() -> Vec<(String, PathBuf)> {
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

/// `path` canonicalized, if it has no `..` and ends up under one of `roots` (themselves canonical).
fn resolve(roots: &[PathBuf], path: &str) -> Result<PathBuf, FilesError> {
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

fn secs(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_secs())
}

/// The entries of a folder, folders first, then by name (case-insensitive).
fn list_in(roots: &[PathBuf], path: &str) -> Result<Vec<FileEntry>, FilesError> {
    let dir = resolve(roots, path)?;
    if !dir.is_dir() {
        return Err(FilesError::NotDir(path.to_owned()));
    }
    let mut rows: Vec<FileEntry> = fs::read_dir(&dir)
        .map_err(io_err(&dir))?
        .filter_map(Result::ok)
        .take(MAX_ENTRIES)
        .map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let full = e.path();
            // Metadata follows the link; a link that leaves the roots, or dangles, is blocked.
            let inside = fs::canonicalize(&full)
                .ok()
                .is_some_and(|c| roots.iter().any(|r| c.starts_with(r)));
            let meta = fs::metadata(&full).ok();
            let is_dir = inside && meta.as_ref().is_some_and(fs::Metadata::is_dir);
            FileEntry {
                name,
                kind: if is_dir { EntryKind::Dir } else { EntryKind::File },
                size: meta.as_ref().map_or(0, fs::Metadata::len),
                modified: meta.as_ref().map_or(0, secs),
                blocked: !inside,
            }
        })
        .collect();
    rows.sort_by(|a, b| {
        (a.kind != EntryKind::Dir)
            .cmp(&(b.kind != EntryKind::Dir))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.name.cmp(&b.name))
    });
    Ok(rows)
}

fn image_mime(path: &Path) -> Option<&'static str> {
    match path.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "svg" => Some("image/svg+xml"),
        _ => None,
    }
}

/// A file's content: text (valid UTF-8, no NUL, up to 1 MB), an image (up to 5 MB), else binary.
fn read_in(roots: &[PathBuf], path: &str) -> Result<FileData, FilesError> {
    let file = resolve(roots, path)?;
    let meta = fs::metadata(&file).map_err(io_err(&file))?;
    if !meta.is_file() {
        return Err(FilesError::NotFile(path.to_owned()));
    }
    let size = meta.len();
    let binary = |size| FileData { kind: ContentKind::Binary, content: String::new(), mime: String::new(), size };

    if let Some(mime) = image_mime(&file) {
        if size > MAX_IMAGE {
            return Ok(binary(size));
        }
        let bytes = fs::read(&file).map_err(io_err(&file))?;
        return Ok(FileData {
            kind: ContentKind::Image,
            content: base64::engine::general_purpose::STANDARD.encode(bytes),
            mime: mime.to_owned(),
            size,
        });
    }
    if size > MAX_TEXT {
        return Ok(binary(size));
    }
    let mut bytes = Vec::new();
    fs::File::open(&file)
        .and_then(|f| f.take(MAX_TEXT).read_to_end(&mut bytes))
        .map_err(io_err(&file))?;
    match String::from_utf8(bytes) {
        Ok(text) if !text.contains('\0') => Ok(FileData { kind: ContentKind::Text, content: text, mime: String::new(), size }),
        _ => Ok(binary(size)),
    }
}

/// Shows the path in the OS file manager.
fn reveal_in(roots: &[PathBuf], path: &str) -> Result<(), FilesError> {
    let real = resolve(roots, path)?;
    let mut cmd = if cfg!(target_os = "macos") {
        let mut c = crate::quiet::hidden(Command::new("open"));
        c.arg("-R").arg(&real);
        c
    } else if cfg!(windows) {
        let mut c = crate::quiet::hidden(Command::new("explorer"));
        c.arg(format!("/select,{}", real.display()));
        c
    } else {
        let mut c = crate::quiet::hidden(Command::new("xdg-open"));
        c.arg(real.parent().unwrap_or(&real));
        c
    };
    cmd.spawn().map(|_| ()).map_err(|e| FilesError::Io(e.to_string()))
}

fn sandbox() -> Vec<PathBuf> {
    roots_now().into_iter().map(|(_, p)| p).collect()
}

/// `roots` — `.claude` and `repos`, as they exist on this computer.
#[tauri::command]
async fn roots() -> Vec<Root> {
    roots_now()
        .into_iter()
        .map(|(name, p)| Root { name, path: p.display().to_string() })
        .collect()
}

/// `list` — the entries of a folder inside the sandbox.
#[tauri::command]
async fn list(path: String) -> Result<Vec<FileEntry>, FilesError> {
    tokio::task::spawn_blocking(move || list_in(&sandbox(), &path))
        .await
        .map_err(|e| FilesError::Io(e.to_string()))?
}

/// `read` — a file's content, capped.
#[tauri::command]
async fn read(path: String) -> Result<FileData, FilesError> {
    tokio::task::spawn_blocking(move || read_in(&sandbox(), &path))
        .await
        .map_err(|e| FilesError::Io(e.to_string()))?
}

/// `reveal` — Open in Finder (or the OS's file manager).
#[tauri::command]
async fn reveal(path: String) -> Result<(), FilesError> {
    reveal_in(&sandbox(), &path)
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("files")
        .invoke_handler(tauri::generate_handler![roots, list, read, reveal])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
