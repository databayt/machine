//! The notes folder on disk: path rules, hashing, atomic writes, the sync index, front matter,
//! slugs. Nothing here talks to kun.

use std::{
    fmt::Write as _,
    fs,
    io::Write as _,
    path::{Path, PathBuf},
};

use sha2::{Digest, Sha256};
use walkdir::WalkDir;

use super::model::{NotesError, SyncIndex};

/// Largest note body, in bytes (kun answers 413 above it).
pub const MAX_BODY: usize = 256 * 1024;
/// Longest note path, in characters.
pub(super) const MAX_PATH_CHARS: usize = 200;
/// The sync index, a dot-file so it is never listed.
pub const INDEX_FILE: &str = ".sync.json";

fn io(path: &Path, e: &std::io::Error) -> NotesError {
    NotesError::Io(format!("{}: {e}", path.display()))
}

// ---- paths ------------------------------------------------------------------------------------

/// A combining mark (Arabic harakat, Latin accents as separate marks): alphabetic to Rust, not a
/// letter to kun's `\p{L}`.
pub(super) fn is_mark(c: char) -> bool {
    matches!(c,
        '\u{0300}'..='\u{036F}' | '\u{0483}'..='\u{0489}' | '\u{0591}'..='\u{05C7}'
        | '\u{0610}'..='\u{061A}' | '\u{064B}'..='\u{065F}' | '\u{0670}'
        | '\u{06D6}'..='\u{06ED}' | '\u{200C}' | '\u{200D}'
    )
}

/// `\p{L}` or `\p{N}` (close enough; marks are excluded).
pub(super) fn is_edge(c: char) -> bool {
    (c.is_alphabetic() || c.is_numeric()) && !is_mark(c)
}

fn valid_segment(seg: &str) -> bool {
    let mut chars = seg.chars();
    let (Some(first), Some(last)) = (chars.next(), seg.chars().next_back()) else {
        return false;
    };
    (is_edge(first) || first == '_' || first == '-')
        && (is_edge(last) || last == '_' || last == '-')
        && seg
            .chars()
            .all(|c| is_edge(c) || matches!(c, '_' | '-' | ' ' | '.'))
}

/// The path rule of the kun notes API: relative, `/`-separated, each segment starts and ends with
/// a letter, digit, `_` or `-` and holds only those, spaces and dots inside; no `..`, no leading
/// dot, ends in `.md`, at most 200 characters.
#[must_use]
#[allow(clippy::case_sensitive_file_extension_comparisons, reason = "kun requires exactly `.md`")]
pub fn valid_path(path: &str) -> bool {
    path.chars().count() <= MAX_PATH_CHARS
        && path.ends_with(".md")
        && !path.contains("..")
        && path.split('/').all(valid_segment)
}

/// # Errors
/// [`NotesError::Invalid`] when `path` breaks [`valid_path`].
pub fn check_path(path: &str) -> Result<(), NotesError> {
    if valid_path(path) {
        Ok(())
    } else {
        Err(NotesError::Invalid("note path is not allowed"))
    }
}

/// Where `path` (already validated) lives under `dir`.
#[must_use]
pub fn file_of(dir: &Path, path: &str) -> PathBuf {
    path.split('/').fold(dir.to_path_buf(), |p, seg| p.join(seg))
}

/// `~/.kun/machine/notes`, created on first use.
///
/// Never under Documents: macOS guards that folder with a privacy prompt, and the background sync
/// touching it asked the person for access on every launch. The notes live on kun, so the next sync
/// fills this folder again.
///
/// # Errors
/// When the folder cannot be created.
pub fn notes_dir() -> Result<PathBuf, NotesError> {
    // An own space keeps its notes apart, so none of them is synced with kun after a switch back.
    let machine = crate::settings::machine_dir().map_err(|_| NotesError::Invalid("this computer has no home folder"))?;
    let dir = crate::space::root_in(&machine).unwrap_or(machine).join("notes");
    fs::create_dir_all(&dir).map_err(|e| io(&dir, &e))?;
    Ok(dir)
}

// ---- hashing and files --------------------------------------------------------------------------

/// Lowercase SHA-256 hex of the bytes: the note hash.
#[must_use]
pub fn hash_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().fold(String::with_capacity(64), |mut s, b| {
        let _ = write!(s, "{b:02x}");
        s
    })
}

/// The hash of a file, `None` when it is missing.
///
/// # Errors
/// On any read failure other than "not found".
pub fn read_hash(file: &Path) -> Result<Option<String>, NotesError> {
    match fs::read(file) {
        Ok(bytes) => Ok(Some(hash_hex(&bytes))),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(io(file, &e)),
    }
}

/// Writes through a temp file in the same folder, then renames over the target.
///
/// # Errors
/// When the folder, the temp file or the rename fails.
pub fn write_atomic(file: &Path, bytes: &[u8]) -> Result<(), NotesError> {
    let parent = file.parent().ok_or(NotesError::Invalid("note has no folder"))?;
    fs::create_dir_all(parent).map_err(|e| io(parent, &e))?;
    let name = file.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let tmp = parent.join(format!(".{name}.tmp"));
    let result = fs::File::create(&tmp)
        .and_then(|mut f| f.write_all(bytes).and_then(|()| f.sync_all()))
        .and_then(|()| fs::rename(&tmp, file));
    if let Err(e) = result {
        let _ = fs::remove_file(&tmp);
        return Err(io(file, &e));
    }
    Ok(())
}

/// Removes empty folders from `file`'s parent up to (not including) `root`.
pub fn prune(root: &Path, file: &Path) {
    let mut cur = file.parent();
    while let Some(d) = cur {
        if d == root || !d.starts_with(root) || fs::remove_dir(d).is_err() {
            break;
        }
        cur = d.parent();
    }
}

/// A note file found on disk.
#[derive(Debug, Clone)]
pub struct Local {
    pub path: String,
    pub file: PathBuf,
}

/// Every valid note under `dir`: no dot-files or dot-folders, no symlinks, valid paths only.
#[must_use]
pub fn scan(dir: &Path) -> Vec<Local> {
    let mut out: Vec<Local> = WalkDir::new(dir)
        .follow_links(false)
        .into_iter()
        .filter_entry(|e| e.depth() == 0 || !e.file_name().to_string_lossy().starts_with('.'))
        .filter_map(Result::ok)
        .filter(|e| e.file_type().is_file())
        .filter_map(|e| {
            let rel = e.path().strip_prefix(dir).ok()?;
            let parts: Option<Vec<&str>> = rel.components().map(|c| c.as_os_str().to_str()).collect();
            let path = parts?.join("/");
            valid_path(&path).then(|| Local { path, file: e.into_path() })
        })
        .collect();
    out.sort_by(|a, b| a.path.cmp(&b.path));
    out
}

// ---- the sync index ----------------------------------------------------------------------------

/// The index, empty when missing or unreadable (the next sync then treats every file as new).
#[must_use]
pub fn load_index(dir: &Path) -> SyncIndex {
    let file = dir.join(INDEX_FILE);
    match fs::read_to_string(&file) {
        Ok(text) => serde_json::from_str(&text).unwrap_or_else(|e| {
            tracing::warn!("sync index unreadable, starting over: {e}");
            SyncIndex::default()
        }),
        Err(_) => SyncIndex::default(),
    }
}

/// # Errors
/// When the index cannot be written.
pub fn save_index(dir: &Path, index: &SyncIndex) -> Result<(), NotesError> {
    let text = serde_json::to_string_pretty(index).map_err(|e| NotesError::Io(e.to_string()))?;
    write_atomic(&dir.join(INDEX_FILE), text.as_bytes())
}

pub use super::{
    frontmatter::{FrontMatter, preview_of, quote, slug, split_front_matter, title_of},
    names::{conflict_path, date_of, hhmm_of, is_conflict, now_iso},
    notefile::{create_in, linked_in, list_in, note_file},
};
