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
            let inside = fs::canonicalize(&full).is_ok_and(|c| roots.iter().any(|r| c.starts_with(r)));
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

// ----------------------------------------------------------------------------- @ path tags

/// The most matches `complete` returns.
const MAX_MATCHES: usize = 50;
/// The most tags `tags` resolves.
const MAX_TAGS: usize = 20;
/// Folders that are never offered unless the person typed their name.
const SKIPPED: [&str; 4] = [".git", "node_modules", "target", ".next"];

/// One path the person may tag with `@`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "files/types.ts")]
pub struct PathMatch {
    /// The absolute path (a symlink under its own path).
    pub path: String,
    /// What the person would see, in the form they typed: `~/machine/`, `src/components/`; a folder's ends with a separator.
    pub shown: String,
    pub dir: bool,
}

fn separators() -> &'static [char] {
    if cfg!(windows) { &['/', '\\'] } else { &['/'] }
}

/// `path` with `.` and `..` folded away lexically (no disk access, so a link is not followed).
fn lexical(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in path.components() {
        match c {
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    out.push("..");
                }
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// What `text` (a folder part or a whole tag) names on disk: `~` is the home folder, an absolute path stands,
/// anything else starts at `base`, else home. `None` for an empty text or one with a NUL.
fn expand(home: &Path, base: Option<&Path>, text: &str) -> Option<PathBuf> {
    if text.contains('\0') {
        return None;
    }
    let rest = |t: &str| t.trim_start_matches(separators()).to_owned();
    let path = if text == "~" {
        home.to_path_buf()
    } else if let Some(r) = text.strip_prefix("~/").or_else(|| cfg!(windows).then(|| text.strip_prefix("~\\")).flatten()) {
        home.join(rest(r))
    } else if Path::new(text).is_absolute() {
        PathBuf::from(text)
    } else {
        base.unwrap_or(home).join(text)
    };
    Some(lexical(&path))
}

/// The paths a query after `@` offers. The folder part is listed and the last part filters it: case-insensitive,
/// names that start with it before names that contain it, folders first, then by name; at most 50. Hidden names
/// only when the last part starts with `.`; `.git`, `node_modules`, `target` and `.next` only when it starts with
/// their name. Names only: no file is opened. A missing or unreadable folder gives nothing. Reads at most
/// [`MAX_ENTRIES`] entries.
fn complete_in(home: &Path, base: Option<&Path>, query: &str) -> Vec<PathMatch> {
    let query = if query == "~" { "~/" } else { query };
    let cut = query.rfind(separators()).map_or(0, |i| i + query[i..].chars().next().map_or(1, char::len_utf8));
    let (folder, last) = query.split_at(cut);
    let Some(dir) = (if folder.is_empty() { Some(base.unwrap_or(home).to_path_buf()) } else { expand(home, base, folder) }) else {
        return Vec::new();
    };
    let Ok(read) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let want = last.to_lowercase();
    let sep = if folder.contains('\\') && cfg!(windows) { '\\' } else { '/' };
    let mut rows: Vec<(u8, PathMatch)> = read
        .filter_map(Result::ok)
        .take(MAX_ENTRIES)
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            if (name.starts_with('.') && !last.starts_with('.')) || (SKIPPED.contains(&name.as_str()) && !last.starts_with(name.as_str())) {
                return None;
            }
            let lower = name.to_lowercase();
            let rank = if lower.starts_with(&want) {
                0
            } else if lower.contains(&want) {
                1
            } else {
                return None;
            };
            let full = e.path();
            let is_dir = fs::metadata(&full).is_ok_and(|m| m.is_dir());
            let shown = format!("{folder}{name}{}", if is_dir { sep.to_string() } else { String::new() });
            Some((rank, PathMatch { path: full.display().to_string(), shown, dir: is_dir }))
        })
        .collect();
    rows.sort_by(|a, b| {
        a.0.cmp(&b.0)
            .then_with(|| b.1.dir.cmp(&a.1.dir))
            .then_with(|| a.1.shown.to_lowercase().cmp(&b.1.shown.to_lowercase()))
            .then_with(|| a.1.shown.cmp(&b.1.shown))
    });
    rows.into_iter().take(MAX_MATCHES).map(|(_, m)| m).collect()
}

/// How long a repo's file list is kept while the person types.
const PROJECT_TTL: std::time::Duration = std::time::Duration::from_secs(10);
type ProjectList = std::sync::Arc<Vec<(String, bool)>>;
static PROJECT: std::sync::Mutex<Option<(PathBuf, std::time::Instant, ProjectList)>> = std::sync::Mutex::new(None);

/// Every file of the repo at `base` (tracked, and new ones git does not ignore) and the folders they sit in, as
/// `(relative path, is folder)`. Empty when git cannot say.
fn project_list(base: &Path) -> ProjectList {
    let mut kept = PROJECT.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    if let Some((dir, at, list)) = kept.as_ref()
        && dir == base
        && at.elapsed() < PROJECT_TTL
    {
        return list.clone();
    }
    let mut git = crate::quiet::hidden(Command::new("git"));
    git.arg("-C").arg(base).args(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
    let out = git.output().ok().filter(|o| o.status.success()).map(|o| o.stdout).unwrap_or_default();
    let mut all = std::collections::BTreeSet::new();
    for file in String::from_utf8_lossy(&out).split('\0').filter(|f| !f.is_empty()) {
        all.insert((file.to_owned(), false));
        for (i, _) in file.match_indices('/') {
            all.insert((file[..i].to_owned(), true));
        }
    }
    let list: ProjectList = std::sync::Arc::new(all.into_iter().collect());
    *kept = Some((base.to_path_buf(), std::time::Instant::now(), list.clone()));
    list
}

/// How well `path` answers `want` (both lowercase), best first: the name is it, starts with it, holds it, the path holds
/// it, or the path has its letters in order. `None`: no match.
fn project_rank(path: &str, want: &str) -> Option<u8> {
    let name = path.rsplit('/').next().unwrap_or(path);
    let stem = name.split_once('.').map_or(name, |(s, _)| s);
    if name == want || stem == want {
        return Some(0);
    }
    if name.starts_with(want) {
        return Some(1);
    }
    if name.contains(want) {
        return Some(2);
    }
    if path.contains(want) {
        return Some(3);
    }
    let mut letters = path.chars();
    want.chars().all(|w| letters.any(|c| c == w)).then_some(4)
}

/// The files and folders anywhere in the repo at `base` that a typed word finds, like the Claude Code CLI's "@": the best
/// match first, then the shorter path; at most 50. A file deleted but still tracked is left out.
fn search_project(base: &Path, query: &str) -> Vec<PathMatch> {
    let want = query.to_lowercase();
    let list = project_list(base);
    let mut hits: Vec<(u8, &(String, bool))> = list.iter().filter_map(|e| project_rank(&e.0.to_lowercase(), &want).map(|r| (r, e))).collect();
    hits.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.0.len().cmp(&b.1.0.len())).then_with(|| a.1.cmp(b.1)));
    hits.into_iter()
        .filter_map(|(_, (rel, dir))| {
            let full = base.join(rel);
            full.exists().then(|| PathMatch { path: full.display().to_string(), shown: if *dir { format!("{rel}/") } else { rel.clone() }, dir: *dir })
        })
        .take(MAX_MATCHES)
        .collect()
}

/// What "@query" offers: a path (`~/`, `/`, `./`, or one that lists something) walks the folders; a word searches the
/// whole selected repo, and a path that lists nothing does too.
fn offer(home: &Path, base: Option<&Path>, query: &str) -> Vec<PathMatch> {
    let Some(repo) = base.filter(|_| !query.is_empty() && !query.starts_with(['~', '.', '/', '\\']) && !Path::new(query).is_absolute()) else {
        return complete_in(home, base, query);
    };
    let walk = || complete_in(home, base, query);
    let search = || search_project(repo, query);
    let first = if query.contains(separators()) { walk() } else { search() };
    if !first.is_empty() {
        return first;
    }
    if query.contains(separators()) { search() } else { walk() }
}

/// Each tag as an existing file or folder, in order, else `None`. At most 20 are read; the rest are `None`.
fn tags_in(home: &Path, base: Option<&Path>, tags: &[String]) -> Vec<Option<PathMatch>> {
    tags.iter()
        .enumerate()
        .map(|(i, tag)| {
            if i >= MAX_TAGS || tag.trim().is_empty() {
                return None;
            }
            let path = expand(home, base, tag)?;
            let meta = fs::metadata(&path).ok()?;
            Some(PathMatch { path: path.display().to_string(), shown: tag.clone(), dir: meta.is_dir() })
        })
        .collect()
}

/// The folder a repo name stands for, resolved the way `ask` resolves `repo`: it must be a repo the profile may
/// use, on the menu and cloned; a name that is not one gives `None` (the query then starts at home).
fn base_dir(repo: Option<&str>) -> Option<PathBuf> {
    let repo = repo.filter(|r| !r.is_empty())?;
    let resolved = crate::profile::current().ok()?;
    let root = crate::repos::repos_root().ok()?;
    let name = crate::chat::validate_repo(Some(repo), &root, &resolved.profile).ok()??;
    Some(crate::chat::code_clone(&resolved, crate::driver::DriverKind::Claude, Some(&name), false, &root).unwrap_or_else(|| root.join(&name)))
}

/// `complete` — the paths a `@` query offers (see [`offer`]). `base` is a repo name, never a path.
#[tauri::command]
async fn complete(query: String, base: Option<String>) -> Vec<PathMatch> {
    tokio::task::spawn_blocking(move || {
        let home = dirs::home_dir()?;
        Some(offer(&home, base_dir(base.as_deref()).as_deref(), &query))
    })
    .await
    .ok()
    .flatten()
    .unwrap_or_default()
}

/// `tags` — each tag as an existing file or folder, in order, else null. At most 20.
#[tauri::command]
async fn tags(tags: Vec<String>, base: Option<String>) -> Vec<Option<PathMatch>> {
    tokio::task::spawn_blocking(move || {
        let Some(home) = dirs::home_dir() else {
            return vec![None; tags.len()];
        };
        tags_in(&home, base_dir(base.as_deref()).as_deref(), &tags)
    })
    .await
    .unwrap_or_default()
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
        .invoke_handler(tauri::generate_handler![roots, list, read, reveal, complete, tags])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
