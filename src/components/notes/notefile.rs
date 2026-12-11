use std::{fmt::Write as _, fs, path::Path, time::UNIX_EPOCH};

use super::{
    frontmatter::{preview_of, quote, slug, split_front_matter, title_of},
    model::{NoteFile, NotesError},
    names::{date_of, is_conflict},
    store::{Local, MAX_BODY, check_path, file_of, scan, write_atomic},
};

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
        preview: preview_of(rest),
        updated_at: mtime_iso(&local.file),
        mail: fm.mail,
        event: fm.event,
        conflict: is_conflict(&local.path),
        path: local.path.clone(),
    }
}

/// The folder other features keep their own synced files in (the team's memory facts). Its files travel with the
/// sync like any note but are not notes: the list leaves them out.
const RESERVED: &str = "memory/";

/// Every note, newest first, the reserved `memory/` folder left out.
#[must_use]
pub fn list_in(dir: &Path) -> Vec<NoteFile> {
    let mut rows: Vec<NoteFile> = scan(dir).iter().filter(|l| !l.path.starts_with(RESERVED)).map(note_file).collect();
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
