use std::path::PathBuf;

use tauri::{Runtime, ipc::Invoke};

use super::{
    archive::archive_now,
    complete::{offer, tags_in},
    queries::{list_in, read_in, reveal_in},
    sandbox::{plain, roots_now, sandbox},
    synced::sources_in,
    types::{FileData, FileEntry, FilesError, PathMatch, Root, Source, SourceKind},
};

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

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![roots, list, read, reveal, complete, tags, sources]
}
