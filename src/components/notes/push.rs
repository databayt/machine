use std::{fs, path::Path};

use super::{
    model::{NotesError, PutNote, PutNoteResponse, SyncIndex, SyncReport},
    store::{self, MAX_BODY},
    sync::{fetch, put_local},
};
use crate::network::api::{Api, ApiError, post_json};

pub(super) async fn push(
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
