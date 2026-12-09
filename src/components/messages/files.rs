//! Files in and out of a message: where a downloaded attachment is saved, and which files may be
//! attached to a send. The page never holds the bytes of a big file; it holds a path.

use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
};

use super::{
    model::{MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS, MAX_ATTACHMENTS_TOTAL_BYTES, MailError, Picked},
    sizes::size_text,
};

/// A file ready to be attached.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OutFile {
    pub name: String,
    pub mime: String,
    pub bytes: Vec<u8>,
}

/// A file name that is safe to create: no folders, no control characters, not hidden, not empty,
/// not huge. An empty or odd name becomes `attachment`.
#[must_use]
pub fn safe_name(raw: &str) -> String {
    let base = raw.rsplit(['/', '\\']).next().unwrap_or_default();
    let cleaned: String = base
        .chars()
        .map(|c| if c.is_control() || matches!(c, ':' | '*' | '?' | '"' | '<' | '>' | '|') { '_' } else { c })
        .collect();
    let cleaned = cleaned.trim().trim_start_matches('.').trim_end_matches(['.', ' ']).to_owned();
    if cleaned.is_empty() {
        return "attachment".to_owned();
    }
    // Keep the extension when the name must be cut.
    if cleaned.chars().count() > 120 {
        let (stem, ext) = cleaned.rsplit_once('.').filter(|(_, e)| e.chars().count() <= 10).unwrap_or((cleaned.as_str(), ""));
        let stem: String = stem.chars().take(100).collect();
        return if ext.is_empty() { stem } else { format!("{stem}.{ext}") };
    }
    cleaned
}

/// `dir/name`, or `dir/name (2).ext` when that exists: a download never overwrites.
#[must_use]
pub fn unique_path(dir: &Path, name: &str) -> PathBuf {
    let name = safe_name(name);
    let first = dir.join(&name);
    if !first.exists() {
        return first;
    }
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() => (s.to_owned(), format!(".{e}")),
        _ => (name.clone(), String::new()),
    };
    (2..10_000).map(|n| dir.join(format!("{stem} ({n}){ext}"))).find(|p| !p.exists()).unwrap_or(first)
}

/// Writes `bytes` into `dir` under a safe, unused name; returns where it went.
///
/// # Errors
/// `failed` when the folder or the file cannot be written.
pub fn save_into(dir: &Path, name: &str, bytes: &[u8]) -> Result<PathBuf, MailError> {
    fs::create_dir_all(dir).map_err(|_| MailError::Failed)?;
    let path = unique_path(dir, name);
    fs::write(&path, bytes).map_err(|_| MailError::Failed)?;
    Ok(path)
}

/// The Downloads folder.
#[must_use]
pub fn downloads_dir() -> Option<PathBuf> {
    dirs::download_dir().or_else(|| dirs::home_dir().map(|h| h.join("Downloads")))
}

/// A content type from the extension; anything unknown is `application/octet-stream`.
#[must_use]
pub fn guess_mime(name: &str) -> &'static str {
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    match ext.as_str() {
        "pdf" => "application/pdf",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "txt" | "log" => "text/plain",
        "csv" => "text/csv",
        "html" | "htm" => "text/html",
        "json" => "application/json",
        "zip" => "application/zip",
        "doc" => "application/msword",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "xls" => "application/vnd.ms-excel",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "ppt" => "application/vnd.ms-powerpoint",
        "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "ics" => "text/calendar",
        "mp3" => "audio/mpeg",
        "mp4" => "video/mp4",
        _ => "application/octet-stream",
    }
}

/// The paths the picker has handed out. Only these may be attached: the page cannot name any other
/// file on the disk.
#[derive(Debug, Default)]
pub struct Allowed(Mutex<HashSet<PathBuf>>);

impl Allowed {
    pub fn allow(&self, p: PathBuf) {
        if let Ok(mut set) = self.0.lock() {
            set.insert(p);
        }
    }
    #[must_use]
    pub fn has(&self, p: &Path) -> bool {
        self.0.lock().is_ok_and(|s| s.contains(p))
    }
}

/// The process-wide list the `attach_pick` command fills.
pub static PICKED: LazyLock<Allowed> = LazyLock::new(Allowed::default);

/// What the picker tells the page about a file: its path, name and size. A folder, a missing file
/// or a file over the limit is left out.
#[must_use]
pub fn describe(path: &Path, allowed: &Allowed) -> Option<Picked> {
    let meta = fs::metadata(path).ok().filter(fs::Metadata::is_file)?;
    if meta.len() > MAX_ATTACHMENT_BYTES {
        return None;
    }
    allowed.allow(path.to_path_buf());
    Some(Picked {
        path: path.to_string_lossy().into_owned(),
        name: safe_name(&path.file_name()?.to_string_lossy()),
        size: u32::try_from(meta.len()).unwrap_or(u32::MAX),
        size_text: size_text(meta.len()),
    })
}

/// Reads the files a send attaches.
///
/// # Errors
/// `too_large` for too many files or bytes, `failed` for a file the picker did not hand out or that
/// cannot be read.
pub fn load(paths: &[String], allowed: &Allowed) -> Result<Vec<OutFile>, MailError> {
    if paths.len() > MAX_ATTACHMENTS {
        return Err(MailError::TooLarge);
    }
    let mut total = 0u64;
    let mut out = Vec::with_capacity(paths.len());
    for p in paths {
        let path = Path::new(p);
        if !allowed.has(path) {
            return Err(MailError::Failed);
        }
        let len = fs::metadata(path).map_err(|_| MailError::Failed)?.len();
        total += len;
        if len > MAX_ATTACHMENT_BYTES || total > MAX_ATTACHMENTS_TOTAL_BYTES {
            return Err(MailError::TooLarge);
        }
        let bytes = fs::read(path).map_err(|_| MailError::Failed)?;
        let name = safe_name(&path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default());
        out.push(OutFile { mime: guess_mime(&name).to_owned(), name, bytes });
    }
    Ok(out)
}
