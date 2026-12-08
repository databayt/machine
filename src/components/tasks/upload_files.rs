use std::path::{Path, PathBuf};

use super::{TaskError, upload_types::{MAX_FILES, Picked, UploadFile}};

/// The content type a CDN object is served with, from the file's extension.
#[must_use]
pub fn content_type_of(name: &str) -> &'static str {
    let ext = name.rsplit_once('.').map_or("", |(_, e)| e).to_ascii_lowercase();
    match ext.as_str() {
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "mkv" => "video/x-matroska",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "wav" => "audio/wav",
        "mp3" => "audio/mpeg",
        "m4a" => "audio/mp4",
        "json" => "application/json",
        "pdf" => "application/pdf",
        "zip" => "application/zip",
        "txt" | "srt" | "vtt" => "text/plain",
        "md" => "text/markdown",
        _ => "application/octet-stream",
    }
}

/// Where a submitted file may come from: the home folder and the usual external-drive folders.
#[must_use]
pub fn allowed_roots(home: &Path) -> Vec<PathBuf> {
    [home, Path::new("/Volumes"), Path::new("/mnt"), Path::new("/media")]
        .iter()
        .filter_map(|p| p.canonicalize().ok())
        .collect()
}

fn valid_file_name(n: &str) -> bool {
    !n.is_empty() && n.chars().count() <= 200 && !n.contains(['/', '\\']) && !n.chars().any(char::is_control)
}

/// Checks the chosen paths: absolute, existing regular files under an allowed root and outside any
/// hidden folder (`~/.ssh`, `~/.kun`), distinct names, at most [`MAX_FILES`].
///
/// # Errors
/// [`TaskError::Invalid`] naming the first rule broken.
pub fn pick_files(paths: &[String], roots: &[PathBuf]) -> Result<Vec<Picked>, TaskError> {
    if paths.is_empty() {
        return Err(TaskError::Invalid("choose at least one file"));
    }
    if paths.len() > MAX_FILES {
        return Err(TaskError::Invalid("at most 20 files at a time"));
    }
    let mut out: Vec<Picked> = Vec::new();
    for raw in paths {
        let given = PathBuf::from(raw);
        if !given.is_absolute() {
            return Err(TaskError::Invalid("a file path must be absolute"));
        }
        let path = given.canonicalize().map_err(|_| TaskError::Invalid("a chosen file was not found"))?;
        let meta = std::fs::metadata(&path).map_err(|_| TaskError::Invalid("a chosen file cannot be read"))?;
        if !meta.is_file() {
            return Err(TaskError::Invalid("only files can be submitted, not folders"));
        }
        let Some(rel) = roots.iter().find_map(|r| path.strip_prefix(r).ok()) else {
            return Err(TaskError::Invalid("a file must be in your home folder or on an external drive"));
        };
        if rel.components().any(|c| c.as_os_str().to_string_lossy().starts_with('.')) {
            return Err(TaskError::Invalid("files inside hidden folders are never submitted"));
        }
        let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        if !valid_file_name(&name) {
            return Err(TaskError::Invalid("a file name is not valid"));
        }
        if out.iter().any(|p| p.file.name == name) {
            return Err(TaskError::Invalid("two chosen files have the same name"));
        }
        let content_type = content_type_of(&name).to_owned();
        out.push(Picked { path, file: UploadFile { name, size: meta.len(), content_type } });
    }
    Ok(out)
}
