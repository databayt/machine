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

/// `/select,"<path>"` for Explorer, which parses its own command line: it wants the path quoted, not the whole
/// argument as Rust would quote it for a path with a space.
#[cfg(windows)]
fn select_arg(cmd: &mut Command, path: &Path) {
    use std::os::windows::process::CommandExt;
    cmd.raw_arg(format!("/select,\"{}\"", path.display()));
}

#[cfg(not(windows))]
fn select_arg(cmd: &mut Command, path: &Path) {
    cmd.arg(format!("/select,{}", path.display()));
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
        select_arg(&mut c, &plain(&real));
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
    // The separator the person typed last (the folder part ends with it).
    let sep = folder.chars().next_back().filter(|c| separators().contains(c)).unwrap_or('/');
    let rows: Vec<(u8, PathMatch)> = read
        .filter_map(Result::ok)
        .take(MAX_ENTRIES)
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let rank = name_rank(&name, last)?;
            let full = e.path();
            let is_dir = fs::metadata(&full).is_ok_and(|m| m.is_dir());
            let shown = format!("{folder}{name}{}", if is_dir { sep.to_string() } else { String::new() });
            Some((rank, PathMatch { path: plain(&full).display().to_string(), shown, dir: is_dir }))
        })
        .collect();
    finish(rows)
}

/// How well a folder entry `name` answers the last typed part `last`: 0 starts with it, 1 holds it (case-insensitive),
/// `None` no match or never offered (hidden names unless `last` starts with `.`; `.git`, `node_modules`, `target`,
/// `.next` unless `last` starts with their name).
fn name_rank(name: &str, last: &str) -> Option<u8> {
    if (name.starts_with('.') && !last.starts_with('.')) || (SKIPPED.contains(&name) && !last.starts_with(name)) {
        return None;
    }
    let (lower, want) = (name.to_lowercase(), last.to_lowercase());
    if lower.starts_with(&want) {
        Some(0)
    } else if lower.contains(&want) {
        Some(1)
    } else {
        None
    }
}

/// Better rank first, folders first, then by name; at most 50.
fn finish(mut rows: Vec<(u8, PathMatch)>) -> Vec<PathMatch> {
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
            full.exists().then(|| PathMatch { path: plain(&full).display().to_string(), shown: if *dir { format!("{rel}/") } else { rel.clone() }, dir: *dir })
        })
        .take(MAX_MATCHES)
        .collect()
}

/// What "@query" offers: a path (`~/`, `/`, `./`, or one that lists something) walks the folders; a word searches the
/// whole selected repo, and a path that lists nothing does too.
fn offer(home: &Path, base: Option<&Path>, query: &str) -> Vec<PathMatch> {
    offer_with(home, base, query, &archive_now)
}

/// [`offer`] with the company archive handed in (looked up only when the query names it).
fn offer_with(home: &Path, base: Option<&Path>, query: &str, archive: &dyn Fn() -> Option<Archive>) -> Vec<PathMatch> {
    if let Some(found) = cloud_complete(home, query, archive) {
        return found;
    }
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

/// Each tag as an existing file or folder, in order, else `None` (a `<source>:` tag is read through [`cloud_tag`]). At most 20 are read; the rest are `None`.
fn tags_in(home: &Path, base: Option<&Path>, tags: &[String]) -> Vec<Option<PathMatch>> {
    tags_with(home, base, tags, &archive_now)
}

/// [`tags_in`] with the company archive handed in.
fn tags_with(home: &Path, base: Option<&Path>, tags: &[String], archive: &dyn Fn() -> Option<Archive>) -> Vec<Option<PathMatch>> {
    tags.iter()
        .enumerate()
        .map(|(i, tag)| {
            if i >= MAX_TAGS || tag.trim().is_empty() {
                return None;
            }
            if let Tag::Source(found) = cloud_tag(home, tag, archive) {
                return found;
            }
            let path = expand(home, base, tag)?;
            let meta = fs::metadata(&path).ok()?;
            Some(PathMatch { path: plain(&path).display().to_string(), shown: tag.clone(), dir: meta.is_dir() })
        })
        .collect()
}

// ----------------------------------------------------------------------------- @ sources: cloud folders and the archive

/// Where a source lives.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "files/types.ts")]
pub enum SourceKind {
    Disk,
    Cloud,
}

/// A place `@` can reference: the home folder, the disk, a synced cloud folder, the company archive.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "files/types.ts")]
pub struct Source {
    /// `home`, `disk`, `drive`, `icloud`, `archive`, or a short lowercase slug (`dropbox`, `onedrive-2`).
    pub id: String,
    /// The service name only, never an account.
    pub name: String,
    pub kind: SourceKind,
}

/// A synced cloud folder on this computer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Synced {
    pub id: String,
    pub name: String,
    /// Canonical.
    pub root: PathBuf,
}

/// The ids no synced folder may take.
const FIXED_IDS: [&str; 3] = ["home", "disk", "archive"];
/// The remote the company archive lives on, and the folder that is its root.
const ARCHIVE_REMOTE: &str = "hidrive:";
const ARCHIVE_ROOT: &str = "hidrive:archive";
/// How long one `rclone` call may run.
const RCLONE_LIMIT: std::time::Duration = std::time::Duration::from_secs(8);
/// How long an archive folder listing is kept, and how long "is rclone set up" is.
const LISTING_TTL: std::time::Duration = std::time::Duration::from_mins(1);
const ARCHIVE_TTL: std::time::Duration = std::time::Duration::from_mins(10);
/// The most bytes of one listing that are read, and the most listings kept.
const MAX_LISTING_BYTES: u64 = 2 * 1024 * 1024;
const MAX_LISTINGS: usize = 200;

/// A service name as a short lowercase id: its ASCII letters and digits.
fn slug(service: &str) -> String {
    service.chars().filter(char::is_ascii_alphanumeric).map(|c| c.to_ascii_lowercase()).collect()
}

/// The service a folder of `~/Library/CloudStorage` belongs to: `GoogleDrive-name@mail.com` is Google Drive. The
/// account part is dropped here and never shown.
fn cloud_service(folder: &str) -> Option<(String, String)> {
    let service: String = folder.chars().take_while(|c| !matches!(c, '-' | '@')).collect();
    let (id, name) = match service.as_str() {
        "GoogleDrive" => ("drive".to_owned(), "Google Drive".to_owned()),
        "OneDrive" => ("onedrive".to_owned(), "OneDrive".to_owned()),
        "Dropbox" => ("dropbox".to_owned(), "Dropbox".to_owned()),
        "Box" => ("box".to_owned(), "Box".to_owned()),
        other => (slug(other), other.to_owned()),
    };
    (id.len() >= 2).then_some((id, name))
}

/// The synced cloud folders under `home`: the services in `~/Library/CloudStorage`, iCloud Drive, and the folders the
/// desktop clients make in the home folder (`Dropbox`, `OneDrive`, `Google Drive`, `iCloudDrive`). A second one of an id
/// is `id-2`. Folders only; nothing is read inside them.
pub(crate) fn synced_in(home: &Path) -> Vec<Synced> {
    let mut found: Vec<(String, String, PathBuf)> = Vec::new();
    let is_dir = |p: &Path| fs::metadata(p).is_ok_and(|m| m.is_dir());
    if let Ok(read) = fs::read_dir(home.join("Library").join("CloudStorage")) {
        let mut names: Vec<String> = read.filter_map(Result::ok).map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| !n.starts_with('.')).collect();
        names.sort();
        for n in names {
            let path = home.join("Library").join("CloudStorage").join(&n);
            if let Some((id, name)) = cloud_service(&n).filter(|_| is_dir(&path)) {
                found.push((id, name, path));
            }
        }
    }
    let icloud = home.join("Library").join("Mobile Documents").join("com~apple~CloudDocs");
    if is_dir(&icloud) {
        found.push(("icloud".to_owned(), "iCloud Drive".to_owned(), icloud));
    }
    for (id, name, dir) in [("drive", "Google Drive", "Google Drive"), ("onedrive", "OneDrive", "OneDrive"), ("dropbox", "Dropbox", "Dropbox"), ("icloud", "iCloud Drive", "iCloudDrive")] {
        let path = home.join(dir);
        if is_dir(&path) {
            found.push((id.to_owned(), name.to_owned(), path));
        }
    }
    let mut out: Vec<Synced> = Vec::new();
    for (id, name, path) in found {
        let root = fs::canonicalize(&path).unwrap_or(path);
        if out.iter().any(|s| s.root == root) {
            continue;
        }
        let n = (1u32..1000).find(|n| {
            let candidate = if *n == 1 { id.clone() } else { format!("{id}-{n}") };
            !FIXED_IDS.contains(&candidate.as_str()) && !out.iter().any(|s| s.id == candidate)
        });
        let Some(n) = n else { continue };
        let (id, name) = if n == 1 { (id, name) } else { (format!("{id}-{n}"), format!("{name} ({n})")) };
        out.push(Synced { id, name, root });
    }
    out
}

/// The canonical roots of the synced cloud folders under `home`.
pub(crate) fn synced_roots(home: &Path) -> Vec<PathBuf> {
    synced_in(home).into_iter().map(|s| s.root).collect()
}

/// The sources that exist on this computer under `home`, the archive left out (see [`sources_now`]).
fn sources_in(home: &Path) -> Vec<Source> {
    let mut out = vec![
        Source { id: "home".into(), name: "Home".into(), kind: SourceKind::Disk },
        Source { id: "disk".into(), name: "Disk".into(), kind: SourceKind::Disk },
    ];
    out.extend(synced_in(home).into_iter().map(|s| Source { id: s.id, name: s.name, kind: SourceKind::Cloud }));
    out
}

// --- the company archive, through rclone

/// `rclone` and how long one call may take.
#[derive(Debug, Clone)]
struct Archive {
    bin: PathBuf,
    limit: std::time::Duration,
}

/// Runs `bin args` and returns its stdout. The call is killed at `limit`; stdin and stderr are closed, and at most
/// [`MAX_LISTING_BYTES`] are read.
fn run_capped(bin: &Path, args: &[&str], limit: std::time::Duration) -> Result<String, FilesError> {
    let mut cmd = crate::quiet::hidden(Command::new(bin));
    cmd.args(args).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null());
    let mut child = cmd.spawn().map_err(|e| FilesError::Io(e.to_string()))?;
    let mut stdout = child.stdout.take().ok_or_else(|| FilesError::Io("no output".into()))?;
    // The reader is not joined: a killed call can leave a grandchild holding the pipe.
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = (&mut stdout).take(MAX_LISTING_BYTES).read_to_end(&mut bytes);
        let _ = tx.send(bytes);
    });
    let deadline = std::time::Instant::now() + limit;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if std::time::Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(FilesError::Io("the archive did not answer in time".into()));
            }
            Ok(None) => std::thread::sleep(std::time::Duration::from_millis(15)),
            Err(e) => return Err(FilesError::Io(e.to_string())),
        }
    };
    let bytes = rx.recv_timeout(std::time::Duration::from_secs(2)).unwrap_or_default();
    if !status.success() {
        return Err(FilesError::Io("the archive could not be read".into()));
    }
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// Whether `rclone listremotes` output names the archive's remote.
fn has_archive_remote(output: &str) -> bool {
    output.lines().any(|l| l.trim() == ARCHIVE_REMOTE)
}

/// `Some` when `bin` has the archive remote configured.
fn detect_archive(bin: &Path, limit: std::time::Duration) -> Option<Archive> {
    let out = run_capped(bin, &["listremotes"], limit).ok()?;
    has_archive_remote(&out).then(|| Archive { bin: bin.to_path_buf(), limit })
}

type ArchiveCache = Option<(std::time::Instant, Option<Archive>)>;
static ARCHIVE: std::sync::Mutex<ArchiveCache> = std::sync::Mutex::new(None);

/// The company archive when `rclone` is installed and has the `hidrive:` remote; remembered for 10 minutes.
fn archive_now() -> Option<Archive> {
    let mut kept = ARCHIVE.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    if let Some((at, found)) = kept.as_ref()
        && at.elapsed() < ARCHIVE_TTL
    {
        return found.clone();
    }
    let found = crate::driver::find_binary("rclone", &crate::driver::search_dirs()).and_then(|bin| detect_archive(&bin, RCLONE_LIMIT));
    *kept = Some((std::time::Instant::now(), found.clone()));
    found
}

/// The path text after `archive:` when it is safe to hand to rclone: no `..`, no control character or backslash, and no
/// leading `-` or `/`.
fn archive_rest(rest: &str) -> Option<&str> {
    let bad = rest.starts_with(['-', '/']) || rest.chars().any(|c| c.is_control() || c == '\\') || rest.split('/').any(|seg| seg == "..");
    (!bad).then_some(rest)
}

/// The rclone path of a folder of the archive (`dir` without a trailing slash, empty for the root).
fn archive_remote(dir: &str) -> String {
    if dir.is_empty() { ARCHIVE_ROOT.to_owned() } else { format!("{ARCHIVE_ROOT}/{dir}") }
}

type Listing = std::sync::Arc<Vec<(String, bool)>>;
type ListingCache = std::collections::HashMap<(PathBuf, String), (std::time::Instant, Listing)>;
static LISTINGS: std::sync::Mutex<Option<ListingCache>> = std::sync::Mutex::new(None);

/// The names in a folder of the archive as `(name, is folder)`, from `rclone lsf --max-depth 1`; kept for 60 seconds
/// per folder. `None` when rclone fails or times out. Reads names only.
fn archive_list(archive: &Archive, dir: &str) -> Option<Listing> {
    let remote = archive_remote(dir);
    let key = (archive.bin.clone(), remote.clone());
    {
        let mut kept = LISTINGS.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let map = kept.get_or_insert_with(ListingCache::new);
        if let Some((at, list)) = map.get(&key)
            && at.elapsed() < LISTING_TTL
        {
            return Some(list.clone());
        }
    }
    let out = run_capped(&archive.bin, &["lsf", "--max-depth", "1", "--", &remote], archive.limit).ok()?;
    let list: Listing = std::sync::Arc::new(
        out.lines()
            .map(|l| l.trim_end_matches('\r'))
            .filter(|l| !l.is_empty())
            .map(|l| match l.strip_suffix('/') {
                Some(name) => (name.to_owned(), true),
                None => (l.to_owned(), false),
            })
            .take(MAX_ENTRIES)
            .collect(),
    );
    let mut kept = LISTINGS.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let map = kept.get_or_insert_with(ListingCache::new);
    map.retain(|_, (at, _)| at.elapsed() < LISTING_TTL);
    if map.len() >= MAX_LISTINGS {
        map.clear();
    }
    map.insert(key, (std::time::Instant::now(), list.clone()));
    Some(list)
}

// --- "<source>:<rest>"

/// `source:rest` split at the first colon, when the word before it looks like a source id.
fn split_source(text: &str) -> Option<(&str, &str)> {
    let (word, rest) = text.split_once(':')?;
    (word.len() >= 2 && word.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')).then_some((word, rest))
}

/// What a `source:` word stands for.
enum Target {
    Synced(PathBuf),
    Archive(Archive),
}

/// The place `word` names on this computer, else `None` (an ordinary query).
fn target(home: &Path, word: &str, archive: &dyn Fn() -> Option<Archive>) -> Option<Target> {
    if word == "archive" {
        return archive().map(Target::Archive);
    }
    synced_in(home).into_iter().find(|s| s.id == word).map(|s| Target::Synced(s.root))
}

/// `rest` as a path under a synced folder, lexically: leading separators are dropped, and a `..`, a NUL, a drive or a
/// root anywhere gives `None`. Disk is not touched.
fn synced_rest(root: &Path, rest: &str) -> Option<PathBuf> {
    if rest.contains('\0') || rest.split(separators()).any(|seg| seg == "..") {
        return None;
    }
    let trimmed = rest.trim_matches(separators());
    if trimmed.is_empty() {
        return Some(root.to_path_buf());
    }
    Path::new(trimmed).components().all(|c| matches!(c, Component::Normal(_) | Component::CurDir)).then(|| root.join(trimmed))
}

/// The matches of `source:rest`: the one folder `rest` names up to its last separator, filtered by what follows.
/// `None` when the word is not a source on this computer.
fn cloud_complete(home: &Path, query: &str, archive: &dyn Fn() -> Option<Archive>) -> Option<Vec<PathMatch>> {
    let (word, rest) = split_source(query)?;
    let target = target(home, word, archive)?;
    let cut = rest.rfind(separators()).map_or(0, |i| i + 1);
    let (folder, last) = rest.split_at(cut);
    let shown_folder = format!("{word}:{folder}");
    Some(match target {
        Target::Synced(root) => {
            let Some(dir) = synced_rest(&root, folder) else { return Some(Vec::new()) };
            let Ok(read) = fs::read_dir(&dir) else { return Some(Vec::new()) };
            let rows = read
                .filter_map(Result::ok)
                .take(MAX_ENTRIES)
                .filter_map(|e| {
                    let name = e.file_name().to_string_lossy().into_owned();
                    let rank = name_rank(&name, last)?;
                    let full = e.path();
                    let is_dir = fs::metadata(&full).is_ok_and(|m| m.is_dir());
                    let shown = format!("{shown_folder}{name}{}", if is_dir { "/" } else { "" });
                    Some((rank, PathMatch { path: plain(&full).display().to_string(), shown, dir: is_dir }))
                })
                .collect();
            finish(rows)
        }
        Target::Archive(a) => {
            if archive_rest(rest).is_none() {
                return Some(Vec::new());
            }
            let dir = folder.trim_end_matches('/');
            let Some(names) = archive_list(&a, dir) else { return Some(Vec::new()) };
            let rows = names
                .iter()
                .filter_map(|(name, is_dir)| {
                    let rank = name_rank(name, last)?;
                    let shown = format!("{shown_folder}{name}{}", if *is_dir { "/" } else { "" });
                    let path = format!("{}/{name}", archive_remote(dir));
                    Some((rank, PathMatch { path, shown, dir: *is_dir }))
                })
                .collect();
            finish(rows)
        }
    })
}

/// What a tag is: an ordinary path, or `source:rest` (naming an existing file or folder, or nothing).
enum Tag {
    Ordinary,
    Source(Option<PathMatch>),
}

/// A `source:rest` tag as an existing file or folder; [`Tag::Ordinary`] when its word is not a source here. Names only:
/// a file is never fetched.
fn cloud_tag(home: &Path, tag: &str, archive: &dyn Fn() -> Option<Archive>) -> Tag {
    let Some((word, rest)) = split_source(tag) else { return Tag::Ordinary };
    let Some(target) = target(home, word, archive) else { return Tag::Ordinary };
    Tag::Source(match target {
        Target::Synced(root) => synced_rest(&root, rest).and_then(|path| {
            let meta = fs::metadata(&path).ok()?;
            Some(PathMatch { path: plain(&path).display().to_string(), shown: tag.to_owned(), dir: meta.is_dir() })
        }),
        Target::Archive(a) => archive_rest(rest).and_then(|rest| {
            let clean = rest.trim_end_matches('/');
            if clean.is_empty() {
                return Some(PathMatch { path: ARCHIVE_ROOT.to_owned(), shown: tag.to_owned(), dir: true });
            }
            let (parent, name) = clean.rsplit_once('/').unwrap_or(("", clean));
            let list = archive_list(&a, parent)?;
            let (_, is_dir) = list.iter().find(|(n, _)| n == name)?;
            Some(PathMatch { path: archive_remote(clean), shown: tag.to_owned(), dir: *is_dir })
        }),
    })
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

/// `sources` — the places `@` can reference on this computer: home, disk, each synced cloud folder (service name only,
/// never the account) and, when `rclone` has the `hidrive:` remote, the company archive.
#[tauri::command]
async fn sources() -> Vec<Source> {
    tokio::task::spawn_blocking(|| {
        let mut out = dirs::home_dir().map(|h| sources_in(&h)).unwrap_or_default();
        if archive_now().is_some() {
            out.push(Source { id: "archive".into(), name: "Company Drive".into(), kind: SourceKind::Cloud });
        }
        out
    })
    .await
    .unwrap_or_default()
}

/// `roots` — `.claude` and `repos`, as they exist on this computer.
#[tauri::command]
async fn roots() -> Vec<Root> {
    roots_now()
        .into_iter()
        .map(|(name, p)| Root { name, path: plain(&p).display().to_string() })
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
        .invoke_handler(tauri::generate_handler![roots, list, read, reveal, complete, tags, sources])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
