use std::{
    fs,
    io::Read as _,
    path::{Path, PathBuf},
    process::Command,
    time::UNIX_EPOCH,
};

use base64::Engine as _;

use super::{
    config::{MAX_ENTRIES, MAX_IMAGE, MAX_TEXT},
    sandbox::{io_err, plain, resolve},
    types::{ContentKind, EntryKind, FileData, FileEntry, FilesError},
};

fn secs(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_secs())
}

/// The entries of a folder, folders first, then by name (case-insensitive).
pub(super) fn list_in(roots: &[PathBuf], path: &str) -> Result<Vec<FileEntry>, FilesError> {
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
pub(super) fn read_in(roots: &[PathBuf], path: &str) -> Result<FileData, FilesError> {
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
pub(super) fn reveal_in(roots: &[PathBuf], path: &str) -> Result<(), FilesError> {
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
