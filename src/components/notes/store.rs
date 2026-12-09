//! The notes folder on disk: path rules, hashing, atomic writes, the sync index, front matter,
//! slugs. Nothing here talks to kun.

use std::{
    fmt::Write as _,
    fs,
    io::Write as _,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

use sha2::{Digest, Sha256};
use walkdir::WalkDir;

use super::model::{NoteFile, NotesError, SyncIndex};

/// Largest note body, in bytes (kun answers 413 above it).
pub const MAX_BODY: usize = 256 * 1024;
/// Longest note path, in characters.
const MAX_PATH_CHARS: usize = 200;
/// The sync index, a dot-file so it is never listed.
pub const INDEX_FILE: &str = ".sync.json";

fn io(path: &Path, e: &std::io::Error) -> NotesError {
    NotesError::Io(format!("{}: {e}", path.display()))
}

// ---- paths ------------------------------------------------------------------------------------

/// A combining mark (Arabic harakat, Latin accents as separate marks): alphabetic to Rust, not a
/// letter to kun's `\p{L}`.
fn is_mark(c: char) -> bool {
    matches!(c,
        '\u{0300}'..='\u{036F}' | '\u{0483}'..='\u{0489}' | '\u{0591}'..='\u{05C7}'
        | '\u{0610}'..='\u{061A}' | '\u{064B}'..='\u{065F}' | '\u{0670}'
        | '\u{06D6}'..='\u{06ED}' | '\u{200C}' | '\u{200D}'
    )
}

/// `\p{L}` or `\p{N}` (close enough; marks are excluded).
fn is_edge(c: char) -> bool {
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
    let dir = crate::settings::machine_dir()
        .map_err(|_| NotesError::Invalid("this computer has no home folder"))?
        .join("notes");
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

// ---- time --------------------------------------------------------------------------------------

/// `YYYY-MM-DD` of an RFC 3339 time.
#[must_use]
pub fn date_of(iso: &str) -> String {
    iso.chars().take(10).collect()
}

/// `HHmm` of an RFC 3339 time.
#[must_use]
pub fn hhmm_of(iso: &str) -> String {
    iso.chars().skip(11).take(5).filter(|c| *c != ':').collect()
}

/// Now, RFC 3339 UTC.
#[must_use]
pub fn now_iso() -> String {
    crate::network::iso_from_unix(
        std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.as_secs()),
    )
}

// ---- conflict copies ---------------------------------------------------------------------------

/// `<stem> conflict <login> <YYYY-MM-DD> <HHmm>.md` beside `path` (parentheses are not allowed by
/// the path rule), unique under `dir`.
#[must_use]
pub fn conflict_path(dir: &Path, path: &str, login: &str, now: &str) -> String {
    let login = if crate::profile::valid_login(login) { login } else { "local" };
    let (folder, name) = path.rsplit_once('/').map_or(("", path), |(f, n)| (f, n));
    let stem = name.strip_suffix(".md").unwrap_or(name);
    let tag = format!(" conflict {login} {} {}", date_of(now), hhmm_of(now));
    let room = MAX_PATH_CHARS.saturating_sub(folder.chars().count() + 1 + tag.chars().count() + 8);
    let stem: String = stem.chars().take(room).collect();
    let stem = stem.trim_end_matches([' ', '.']);
    let prefix = if folder.is_empty() { String::new() } else { format!("{folder}/") };
    let mut candidate = format!("{prefix}{stem}{tag}.md");
    let mut n = 2;
    while file_of(dir, &candidate).exists() {
        candidate = format!("{prefix}{stem}{tag} {n}.md");
        n += 1;
    }
    candidate
}

/// Whether a path names a conflict copy made by [`conflict_path`].
#[must_use]
pub fn is_conflict(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    let stem = name.strip_suffix(".md").unwrap_or(name);
    let Some(at) = stem.rfind(" conflict ") else {
        return false;
    };
    // `<login> <YYYY-MM-DD> <HHmm>` and, for a second copy, ` <n>`.
    let parts: Vec<&str> = stem[at + " conflict ".len()..].split(' ').collect();
    let digits = |s: &str, n: usize| s.len() == n && s.chars().all(|c| c.is_ascii_digit());
    let date_ok = |d: &str| {
        d.len() == 10
            && d.chars().enumerate().all(|(i, c)| if i == 4 || i == 7 { c == '-' } else { c.is_ascii_digit() })
    };
    matches!(parts.len(), 3 | 4)
        && crate::profile::valid_login(parts[0])
        && date_ok(parts[1])
        && digits(parts[2], 4)
        && parts.get(3).is_none_or(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()))
}

// ---- front matter and titles --------------------------------------------------------------------

/// The keys the app reads from a note's leading `---` block.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct FrontMatter {
    pub title: Option<String>,
    pub mail: Option<String>,
    pub event: Option<String>,
}

fn unquote(raw: &str) -> Option<String> {
    let v = raw.trim();
    let inner = if v.len() >= 2 && v.starts_with('"') && v.ends_with('"') {
        let mut out = String::new();
        let mut esc = false;
        for c in v[1..v.len() - 1].chars() {
            if esc {
                out.push(c);
                esc = false;
            } else if c == '\\' {
                esc = true;
            } else {
                out.push(c);
            }
        }
        out
    } else if v.len() >= 2 && v.starts_with('\'') && v.ends_with('\'') {
        v[1..v.len() - 1].to_owned()
    } else {
        v.to_owned()
    };
    let inner = inner.trim().to_owned();
    (!inner.is_empty()).then_some(inner)
}

/// Splits a leading `---\n…\n---\n` block off `text`: the keys read, and the rest of the text.
/// Without a closed block the text is returned whole.
#[must_use]
pub fn split_front_matter(text: &str) -> (FrontMatter, &str) {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut fm = FrontMatter::default();
    let mut offset = 0;
    for (i, line) in text.split_inclusive('\n').enumerate() {
        offset += line.len();
        let t = line.trim_end();
        if i == 0 {
            if t != "---" {
                return (FrontMatter::default(), text);
            }
            continue;
        }
        if t == "---" {
            return (fm, &text[offset..]);
        }
        if let Some((key, value)) = t.split_once(':') {
            match key.trim() {
                "title" => fm.title = unquote(value),
                "mail" => fm.mail = unquote(value),
                "event" => fm.event = unquote(value),
                _ => {}
            }
        }
    }
    (FrontMatter::default(), text)
}

/// A double-quoted front matter value.
#[must_use]
pub fn quote(v: &str) -> String {
    format!("\"{}\"", v.replace('\\', "\\\\").replace('"', "\\\""))
}

/// Front-matter title, else the first `# ` heading, else the file name without `.md`.
#[must_use]
pub fn title_of(fm: &FrontMatter, rest: &str, path: &str) -> String {
    fm.title
        .clone()
        .or_else(|| {
            rest.lines()
                .find_map(|l| l.strip_prefix("# ").map(|t| t.trim().to_owned()))
                .filter(|t| !t.is_empty())
        })
        .unwrap_or_else(|| {
            let name = path.rsplit('/').next().unwrap_or(path);
            name.strip_suffix(".md").unwrap_or(name).to_owned()
        })
}

/// A file name from a title: letters (Arabic too) and digits kept, spaces kept single, anything
/// else a single `-`, combining marks dropped, trimmed, at most 80 characters; empty becomes `note`.
#[must_use]
pub fn slug(title: &str) -> String {
    let mut out = String::new();
    // A run of separators (spaces, `-`, anything not allowed) becomes one: `-` if it held any
    // dash or disallowed character, else a space.
    let mut sep: Option<char> = None;
    for c in title.chars() {
        if is_mark(c) {
            continue;
        }
        if is_edge(c) || c == '_' {
            if let Some(s) = sep.take().filter(|_| !out.is_empty()) {
                out.push(s);
            }
            out.push(c);
        } else if c.is_whitespace() {
            sep.get_or_insert(' ');
        } else {
            sep = Some('-');
        }
    }
    let cut: String = out.chars().take(80).collect();
    let cut = cut.trim_matches([' ', '-']);
    if cut.is_empty() { "note".to_owned() } else { cut.to_owned() }
}

// ---- reading notes -----------------------------------------------------------------------------

fn mtime_iso(file: &Path) -> String {
    let secs = fs::metadata(file)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_secs());
    crate::network::iso_from_unix(secs)
}

/// The `NoteFile` of one note on disk.
#[must_use]
pub fn note_file(local: &Local) -> NoteFile {
    let text = fs::read(&local.file)
        .ok()
        .filter(|b| b.len() <= MAX_BODY)
        .and_then(|b| String::from_utf8(b).ok())
        .unwrap_or_default();
    let (fm, rest) = split_front_matter(&text);
    NoteFile {
        title: title_of(&fm, rest, &local.path),
        updated_at: mtime_iso(&local.file),
        mail: fm.mail,
        event: fm.event,
        conflict: is_conflict(&local.path),
        path: local.path.clone(),
    }
}

/// Every note, newest first.
#[must_use]
pub fn list_in(dir: &Path) -> Vec<NoteFile> {
    let mut rows: Vec<NoteFile> = scan(dir).iter().map(note_file).collect();
    rows.sort_by(|a, b| b.updated_at.cmp(&a.updated_at).then_with(|| a.path.cmp(&b.path)));
    rows
}

/// The notes tied to a mail (Message-ID) or an event (UID).
#[must_use]
pub fn linked_in(dir: &Path, mail: Option<&str>, event: Option<&str>) -> Vec<NoteFile> {
    list_in(dir)
        .into_iter()
        .filter(|n| {
            mail.is_some_and(|m| n.mail.as_deref() == Some(m))
                || event.is_some_and(|e| n.event.as_deref() == Some(e))
        })
        .collect()
}

fn clean_link(v: Option<String>) -> Result<Option<String>, NotesError> {
    match v.map(|s| s.trim().to_owned()).filter(|s| !s.is_empty()) {
        Some(s) if s.chars().count() > 998 || s.chars().any(char::is_control) => {
            Err(NotesError::Invalid("a link is too long or has control characters"))
        }
        other => Ok(other),
    }
}

/// Makes a new note file: `YYYY-MM-DD <slug>.md`, unique, with front matter and a heading.
///
/// # Errors
/// On a bad title or link, or when the file cannot be written.
pub fn create_in(
    dir: &Path,
    title: &str,
    mail: Option<String>,
    event: Option<String>,
    now: &str,
) -> Result<NoteFile, NotesError> {
    let title = title.split_whitespace().collect::<Vec<_>>().join(" ");
    if title.chars().any(char::is_control) || title.chars().count() > 200 {
        return Err(NotesError::Invalid("title is too long or has control characters"));
    }
    let (mail, event) = (clean_link(mail)?, clean_link(event)?);
    let base = format!("{} {}", date_of(now), slug(&title));
    let mut path = format!("{base}.md");
    let mut n = 2;
    while file_of(dir, &path).exists() {
        path = format!("{base} {n}.md");
        n += 1;
    }
    check_path(&path)?;
    let shown = if title.is_empty() { "Untitled".to_owned() } else { title };
    let mut text = format!("---\ntitle: {}\n", quote(&shown));
    if let Some(m) = &mail {
        let _ = writeln!(text, "mail: {}", quote(m));
    }
    if let Some(e) = &event {
        let _ = writeln!(text, "event: {}", quote(e));
    }
    let _ = write!(text, "---\n# {shown}\n\n");
    write_atomic(&file_of(dir, &path), text.as_bytes())?;
    Ok(note_file(&Local { file: file_of(dir, &path), path }))
}
