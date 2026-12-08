//! Submitting a work order: the person's files go to the CDN, then the receipt goes on the issue.
//!
//! kun's `POST /api/machine/upload` answers with one presigned `PUT` link per file (no cloud key
//! ever reaches this machine). Each file is streamed to its link from here with a progress line,
//! hashed on the way, and the run receipt then carries the public links and the hashes. The PUT
//! never carries the machine token: the link is the authority.

use std::{path::Path, sync::Arc};

use super::{TaskError, upload_put::put_url_ok};
use crate::network::{api::{self, Api}, model::Receipt};

pub use super::{
    upload_files::{allowed_roots, content_type_of, pick_files},
    upload_put::{put_client, put_file},
    upload_types::{MAX_FILES, Notes, Picked, SubmitEvent, UploadFile, UploadRequest, UploadResponse, UploadTarget},
};

/// The answer of the upload route, checked and put in the order of `files`.
///
/// # Errors
/// [`TaskError::Refused`] with the server's reason when it says `ok: false`, [`TaskError::Local`]
/// when the answer is not one link per file.
pub fn targets_from(answer: &serde_json::Value, files: &[UploadFile]) -> Result<Vec<UploadTarget>, TaskError> {
    if answer.get("ok").and_then(serde_json::Value::as_bool) == Some(false) {
        let word = answer.get("error").and_then(|e| e.as_str()).unwrap_or("refused");
        let detail = answer.get("detail").and_then(|e| e.as_str());
        return Err(TaskError::Refused(detail.map_or_else(|| word.to_owned(), |d| format!("{word}: {d}"))));
    }
    let bad = |why: &str| TaskError::Local(format!("kun's upload answer is not usable: {why}"));
    let res: UploadResponse = serde_json::from_value(answer.clone()).map_err(|_| bad("no uploads"))?;
    let mut out = Vec::with_capacity(files.len());
    for f in files {
        let t = res.uploads.iter().find(|t| t.name == f.name).ok_or_else(|| bad("a file has no link"))?;
        if !put_url_ok(&t.put_url) || !t.public_url.starts_with("https://") {
            return Err(bad("a link is not https"));
        }
        out.push(UploadTarget {
            content_type: if t.content_type.is_empty() { f.content_type.clone() } else { t.content_type.clone() },
            ..t.clone()
        });
    }
    Ok(out)
}

/// Asks kun for one upload link per file.
///
/// # Errors
/// The server's reason when it refuses; see [`targets_from`].
pub async fn request_uploads(api: &impl Api, id: &str, files: &[UploadFile]) -> Result<Vec<UploadTarget>, TaskError> {
    let req = UploadRequest { id: id.to_owned(), files: files.to_vec() };
    let answer: serde_json::Value = api::post_json(api, "/api/machine/upload", &req).await.map_err(super::claim::refusal)?;
    targets_from(&answer, files)
}

/// The receipt for uploaded files: the public links, their hashes in the same order.
#[must_use]
pub fn receipt_for(id: &str, notes: &Notes, artifacts: Vec<String>, hashes: Vec<String>) -> Receipt {
    let clean = |s: &Option<String>| s.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(str::to_owned);
    Receipt {
        id: id.to_owned(),
        driver: notes.driver.clone(),
        model: notes.model.clone(),
        duration_ms: notes.duration_ms,
        commits: notes.commits.iter().take(super::commits::MAX_COMMITS).cloned().collect(),
        artifacts,
        summary: notes.summary.trim().to_owned(),
        next: clean(&notes.next),
        formula: clean(&notes.formula),
        stage: clean(&notes.stage),
        hashes: Some(hashes),
        receipt_id: None,
    }
}

/// The whole submission: links, files, then the receipt. `on_event` is the chat's progress line.
/// Returns the public links.
///
/// # Errors
/// The server's reason on a refused upload request or receipt; a message on a failed upload. Nothing
/// is posted unless every file is up.
pub async fn submit_with(
    api: &impl Api,
    client: &reqwest::Client,
    outbox_dir: &Path,
    id: &str,
    picked: &[Picked],
    notes: &Notes,
    on_event: Arc<dyn Fn(SubmitEvent) + Send + Sync>,
) -> Result<Vec<String>, TaskError> {
    if notes.summary.trim().is_empty() {
        return Err(TaskError::Invalid("write one line about the work first"));
    }
    let files: Vec<UploadFile> = picked.iter().map(|p| p.file.clone()).collect();
    let targets = request_uploads(api, id, &files).await?;
    let count = u32::try_from(picked.len()).unwrap_or(u32::MAX);
    on_event(SubmitEvent::Prepared { count });
    let (mut urls, mut hashes) = (Vec::new(), Vec::new());
    for (i, (p, t)) in picked.iter().zip(&targets).enumerate() {
        let index = u32::try_from(i).unwrap_or(u32::MAX);
        let (name, total) = (p.file.name.clone(), p.file.size);
        let emit = on_event.clone();
        let progress_name = name.clone();
        let progress: Arc<dyn Fn(u64) + Send + Sync> = Arc::new(move |sent| {
            emit(SubmitEvent::Progress { index, count, name: progress_name.clone(), sent, total });
        });
        let hash = put_file(client, t, &p.path, p.file.size, progress).await?;
        on_event(SubmitEvent::Uploaded { index, count, name, url: t.public_url.clone() });
        urls.push(t.public_url.clone());
        hashes.push(hash);
    }
    on_event(SubmitEvent::Posting);
    // The receipt is saved to the outbox before it is posted: the files are already up, so a failed post keeps
    // the links and is retried (and told to the person as "receipt pending") instead of being lost.
    super::outbox::deliver(api, outbox_dir, receipt_for(id, notes, urls.clone(), hashes), super::outbox::now_secs()).await?;
    Ok(urls)
}

#[cfg(test)]
#[path = "upload_test.rs"]
mod tests;
