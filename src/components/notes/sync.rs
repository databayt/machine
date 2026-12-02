//! The sync: pull what changed on kun, push what changed here. Pure over [`Api`] and a folder,
//! so it is tested against a mock server and a temp dir.
//!
//! Three-way: for every path, the file now (L), the hash it had at the last sync (I, in
//! `.sync.json`) and the server's hash. Nothing is ever overwritten: when both sides changed, the
//! local text moves to a conflict copy first.

use std::{fmt::Write as _, fs, path::Path};

use super::{
    model::{
        NoteDoc, NoteMeta, NoteResponse, NotesError, NotesResponse, PutNote, PutNoteResponse,
        SyncIndex, SyncReport,
    },
    store::{self, MAX_BODY},
};
use crate::network::api::{Api, ApiError, get_json, post_json};

/// Pages of the pull loop before it gives up and tries again next time.
const MAX_PAGES: usize = 200;

/// Percent-encodes a query value (everything but the unreserved characters).
#[must_use]
pub fn encode(s: &str) -> String {
    s.bytes().fold(String::new(), |mut out, b| {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(char::from(b));
        } else {
            let _ = write!(out, "%{b:02X}");
        }
        out
    })
}

fn list_url(since: Option<&str>) -> String {
    since.map_or_else(
        || "/api/machine/notes".to_owned(),
        |s| format!("/api/machine/notes?since={}", encode(s)),
    )
}

/// The server's copy of one note; `None` when it answers 404.
async fn fetch(api: &impl Api, path: &str) -> Result<Option<NoteDoc>, NotesError> {
    match get_json::<NoteResponse>(api, &format!("/api/machine/notes?path={}", encode(path))).await
    {
        Ok(r) => Ok(Some(r.note)),
        Err(ApiError::Status { status: 404, .. }) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

/// Writes the server's text to `path` and records it as synced. Returns the hash of what was written.
fn put_local(dir: &Path, index: &mut SyncIndex, path: &str, body: &str) -> Result<(), NotesError> {
    store::write_atomic(&store::file_of(dir, path), body.as_bytes())?;
    index.files.insert(path.to_owned(), store::hash_hex(body.as_bytes()));
    Ok(())
}

/// Runs one sync of `dir` against kun. The index is saved even when a step fails midway.
///
/// # Errors
/// [`ApiError::NoToken`] (nothing is touched), a transport or server failure, or a disk failure.
pub async fn run(
    api: &impl Api,
    dir: &Path,
    login: &str,
    now: &str,
) -> Result<SyncReport, NotesError> {
    let mut index = store::load_index(dir);
    let mut report = SyncReport { at: now.to_owned(), ..SyncReport::default() };
    let pulled = pull(api, dir, login, now, &mut index, &mut report).await;
    let saved = store::save_index(dir, &index);
    pulled?;
    saved?;
    let pushed = push(api, dir, login, now, &mut index, &mut report).await;
    let saved = store::save_index(dir, &index);
    pushed?;
    saved?;
    Ok(report)
}

// ---- pull ----------------------------------------------------------------------------------------

async fn pull(
    api: &impl Api,
    dir: &Path,
    login: &str,
    now: &str,
    index: &mut SyncIndex,
    report: &mut SyncReport,
) -> Result<(), NotesError> {
    let mut since = index.cursor.clone();
    let mut finished_at = None;
    for _ in 0..MAX_PAGES {
        let page: NotesResponse = get_json(api, &list_url(since.as_deref())).await?;
        for meta in &page.notes {
            apply_meta(api, dir, login, now, index, report, meta).await?;
        }
        if !page.more {
            finished_at = Some(page.now);
            break;
        }
        // The next page starts where this one ended; stop if it cannot advance.
        let next = page.notes.iter().map(|m| m.updated_at.as_str()).max();
        match next {
            Some(n) if Some(n) != since.as_deref() => since = Some(n.to_owned()),
            _ => break,
        }
    }
    // The cursor moves only after the whole batch was applied.
    if let Some(at) = finished_at {
        index.cursor = Some(at);
    }
    Ok(())
}

async fn apply_meta(
    api: &impl Api,
    dir: &Path,
    login: &str,
    now: &str,
    index: &mut SyncIndex,
    report: &mut SyncReport,
    meta: &NoteMeta,
) -> Result<(), NotesError> {
    if !store::valid_path(&meta.path) {
        tracing::warn!("kun listed a note path that is not allowed; skipped");
        return Ok(());
    }
    let path = meta.path.as_str();
    let file = store::file_of(dir, path);
    let local = store::read_hash(&file)?;
    let known = index.files.get(path).cloned();
    let server = meta.hash.to_ascii_lowercase();

    if meta.deleted {
        match &local {
            None => {
                index.files.remove(path);
            }
            Some(l) if Some(l) == known.as_ref() => {
                fs::remove_file(&file).map_err(|e| NotesError::Io(format!("{path}: {e}")))?;
                store::prune(dir, &file);
                index.files.remove(path);
                report.deleted += 1;
            }
            // Edited here since the last sync: keep it; the push step brings it back.
            Some(_) => {}
        }
        return Ok(());
    }
    if local.as_deref() == Some(server.as_str()) {
        index.files.insert(path.to_owned(), server);
        return Ok(());
    }
    // The server still has what we last synced: whatever differs here is ours to push.
    if known.as_deref() == Some(server.as_str()) {
        return Ok(());
    }
    if local.is_none() || local == known {
        if let Some(doc) = fetch(api, path).await?.filter(|d| !d.meta.deleted) {
            put_local(dir, index, path, &doc.body)?;
            report.pulled += 1;
        }
        return Ok(());
    }
    // Both changed: the server copy comes in, the local text is kept beside it.
    let Some(doc) = fetch(api, path).await? else { return Ok(()) };
    if doc.meta.deleted {
        return Ok(());
    }
    let copy = store::conflict_path(dir, path, login, now);
    let copy_file = store::file_of(dir, &copy);
    if let Some(parent) = copy_file.parent() {
        fs::create_dir_all(parent).map_err(|e| NotesError::Io(format!("{copy}: {e}")))?;
    }
    fs::rename(&file, &copy_file).map_err(|e| NotesError::Io(format!("{path}: {e}")))?;
    put_local(dir, index, path, &doc.body)?;
    report.pulled += 1;
    report.conflicts.push(copy);
    Ok(())
}

// ---- push ----------------------------------------------------------------------------------------

async fn push(
    api: &impl Api,
    dir: &Path,
    login: &str,
    now: &str,
    index: &mut SyncIndex,
    report: &mut SyncReport,
) -> Result<(), NotesError> {
    for local in store::scan(dir) {
        let Ok(bytes) = fs::read(&local.file) else { continue };
        let hash = store::hash_hex(&bytes);
        if index.files.get(&local.path) == Some(&hash) {
            continue;
        }
        let Some(text) = String::from_utf8(bytes).ok().filter(|t| t.len() <= MAX_BODY) else {
            tracing::warn!("a note is not UTF-8 text or is over 256 KiB; not sent");
            continue;
        };
        push_one(api, dir, login, now, index, report, &local.path, &text, &hash).await?;
    }
    let gone: Vec<(String, String)> = index
        .files
        .iter()
        .filter(|(p, _)| store::valid_path(p) && !store::file_of(dir, p).exists())
        .map(|(p, h)| (p.clone(), h.clone()))
        .collect();
    for (path, hash) in gone {
        push_delete(api, dir, index, report, &path, &hash).await?;
    }
    Ok(())
}

/// How the server took a write.
enum Put {
    Done,
    Conflict,
    /// A 4xx that retrying cannot fix (bad path, too big): leave the file alone.
    Refused,
}

async fn put(api: &impl Api, body: &PutNote<'_>) -> Result<Put, NotesError> {
    match post_json::<PutNoteResponse>(api, "/api/machine/notes", body).await {
        Ok(_) => Ok(Put::Done),
        Err(ApiError::Status { status: 409, .. }) => Ok(Put::Conflict),
        Err(ApiError::Status { status, body }) if (400..500).contains(&status) => {
            tracing::warn!("kun refused a note ({status}): {body}");
            Ok(Put::Refused)
        }
        Err(e) => Err(e.into()),
    }
}

#[allow(clippy::too_many_arguments, reason = "one note's push needs its whole context")]
async fn push_one(
    api: &impl Api,
    dir: &Path,
    login: &str,
    now: &str,
    index: &mut SyncIndex,
    report: &mut SyncReport,
    path: &str,
    text: &str,
    hash: &str,
) -> Result<(), NotesError> {
    let base = index.files.get(path).cloned();
    let req = PutNote { path, body: text, base_hash: base.as_deref(), deleted: false };
    match put(api, &req).await? {
        Put::Done => {
            index.files.insert(path.to_owned(), hash.to_owned());
            report.pushed += 1;
        }
        Put::Refused => {}
        Put::Conflict => {
            // The 409 body may be cut short: ask for the server's copy by path.
            let Some(doc) = fetch(api, path).await? else { return Ok(()) };
            if doc.meta.deleted {
                // Deleted on kun while edited here: bring it back on top of the tombstone.
                let again = PutNote { base_hash: Some(&doc.meta.hash), ..req };
                if matches!(put(api, &again).await?, Put::Done) {
                    index.files.insert(path.to_owned(), hash.to_owned());
                    report.pushed += 1;
                }
            } else if doc.meta.hash.eq_ignore_ascii_case(hash) {
                index.files.insert(path.to_owned(), hash.to_owned());
            } else {
                let copy = store::conflict_path(dir, path, login, now);
                store::write_atomic(&store::file_of(dir, &copy), text.as_bytes())?;
                put_local(dir, index, path, &doc.body)?;
                report.pulled += 1;
                report.conflicts.push(copy);
            }
        }
    }
    Ok(())
}

async fn push_delete(
    api: &impl Api,
    dir: &Path,
    index: &mut SyncIndex,
    report: &mut SyncReport,
    path: &str,
    hash: &str,
) -> Result<(), NotesError> {
    let req = PutNote { path, body: "", base_hash: Some(hash), deleted: true };
    match put(api, &req).await? {
        Put::Done => {
            index.files.remove(path);
            report.pushed += 1;
        }
        Put::Refused => {}
        Put::Conflict => {
            let Some(doc) = fetch(api, path).await? else {
                index.files.remove(path);
                return Ok(());
            };
            if doc.meta.deleted {
                index.files.remove(path);
            } else {
                // Someone edited it after our last sync: their version wins the file back.
                put_local(dir, index, path, &doc.body)?;
                report.pulled += 1;
            }
        }
    }
    Ok(())
}
