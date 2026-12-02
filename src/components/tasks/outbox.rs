//! The receipt outbox: a receipt is written to disk before it is posted and removed only when kun has it.
//!
//! The files of a submission may already be on the CDN when the receipt POST fails (offline, a timeout, a 5xx).
//! Without this the links would be lost with the error. One JSON file per receipt in `<machine dir>/outbox/`,
//! named by the receipt's stable `receiptId`, so a retry after a timeout carries the same id and kun posts the
//! comment once. Retries run on every heartbeat tick (and so at app start) with a growing delay; a refusal
//! (not the holder, closed, private text) is kept but not retried until the person asks.

use std::{
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use ts_rs::TS;

use super::{TaskError, receipt_with};
use crate::network::{api::Api, model::Receipt};

/// The longest wait between two tries.
const MAX_BACKOFF_SECS: u64 = 3600;

/// One receipt waiting to be delivered.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pending {
    pub receipt: Receipt,
    pub saved_at: u64,
    pub attempts: u32,
    /// Unix seconds: not before this.
    pub next_try: u64,
    /// The last transient failure.
    #[serde(default)]
    pub error: Option<String>,
    /// kun said no: kept, not retried until the person asks.
    #[serde(default)]
    pub refused: Option<String>,
}

/// What the UI shows of a pending receipt.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "tasks/types.ts")]
pub struct PendingView {
    pub receipt_id: String,
    /// `databayt/<repo>#<n>`
    pub task: String,
    pub attempts: u32,
    pub error: Option<String>,
    /// kun's reason, when it refused.
    pub refused: Option<String>,
}

enum Outcome {
    Posted,
    Refused(String),
    Transient(String),
}

/// How a delivery ended.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Delivery {
    /// kun has it.
    Posted,
    /// Saved; will be retried. The reason is the last failure.
    Queued(String),
}

#[must_use]
pub fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// Where the outbox lives.
#[must_use]
pub fn dir() -> Option<PathBuf> {
    crate::pack::machine_dir().ok().map(|d| d.join("outbox"))
}

/// A stable id for a receipt: `r-` and 24 hex characters of a hash over the task, the time and a counter.
#[must_use]
pub fn new_receipt_id(task: &str) -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static N: AtomicU64 = AtomicU64::new(0);
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let mut h = Sha256::new();
    h.update(task.as_bytes());
    h.update(nanos.to_le_bytes());
    h.update(N.fetch_add(1, Ordering::Relaxed).to_le_bytes());
    h.update(std::process::id().to_le_bytes());
    let hex = h.finalize().iter().take(12).fold(String::new(), |mut s, b| {
        use std::fmt::Write as _;
        let _ = write!(s, "{b:02x}");
        s
    });
    format!("r-{hex}")
}

/// Seconds to wait after `attempts` failures: 30 s, 1 min, 2 min … up to an hour.
#[must_use]
pub fn backoff_secs(attempts: u32) -> u64 {
    30u64.saturating_mul(1u64 << attempts.min(7)).min(MAX_BACKOFF_SECS)
}

fn file_of(dir: &Path, receipt_id: &str) -> PathBuf {
    dir.join(format!("{receipt_id}.json"))
}

fn write(dir: &Path, p: &Pending) -> Result<(), TaskError> {
    let local = |e: std::io::Error| TaskError::Local(format!("could not save the receipt: {e}"));
    let id = p.receipt.receipt_id.as_deref().unwrap_or_default();
    fs::create_dir_all(dir).map_err(local)?;
    let tmp = dir.join(format!("{id}.tmp"));
    let text = serde_json::to_string_pretty(p).map_err(|e| TaskError::Local(e.to_string()))?;
    fs::write(&tmp, text).map_err(local)?;
    fs::rename(&tmp, file_of(dir, id)).map_err(local)
}

fn remove(dir: &Path, receipt_id: &str) {
    let _ = fs::remove_file(file_of(dir, receipt_id));
}

/// Every pending receipt, oldest first. Unreadable files are skipped.
#[must_use]
pub fn list(dir: &Path) -> Vec<Pending> {
    let Ok(rd) = fs::read_dir(dir) else { return Vec::new() };
    let mut all: Vec<Pending> = rd
        .filter_map(Result::ok)
        .filter(|e| e.path().extension().is_some_and(|x| x == "json"))
        .filter_map(|e| serde_json::from_str(&fs::read_to_string(e.path()).ok()?).ok())
        .collect();
    all.sort_by_key(|p| p.saved_at);
    all
}

#[must_use]
pub fn views(dir: &Path) -> Vec<PendingView> {
    list(dir)
        .into_iter()
        .filter_map(|p| {
            Some(PendingView {
                receipt_id: p.receipt.receipt_id.clone()?,
                task: p.receipt.id.clone(),
                attempts: p.attempts,
                error: p.error,
                refused: p.refused,
            })
        })
        .collect()
}

/// Forgets a pending receipt (the person's choice).
pub fn discard(dir: &Path, receipt_id: &str) {
    if receipt_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        remove(dir, receipt_id);
    }
}

/// One try at a saved receipt: removes it on success, records the failure otherwise.
async fn attempt(api: &impl Api, dir: &Path, mut p: Pending, now: u64) -> Outcome {
    let id = p.receipt.receipt_id.clone().unwrap_or_default();
    match receipt_with(api, &p.receipt).await {
        Ok(()) => {
            remove(dir, &id);
            Outcome::Posted
        }
        Err(TaskError::Refused(why)) => {
            p.refused = Some(why.clone());
            p.error = None;
            let _ = write(dir, &p);
            Outcome::Refused(why)
        }
        Err(e) => {
            p.attempts += 1;
            p.next_try = now + backoff_secs(p.attempts);
            p.error = Some(e.to_string());
            p.refused = None;
            let _ = write(dir, &p);
            Outcome::Transient(e.to_string())
        }
    }
}

/// Saves the receipt, then posts it. A receipt that breaks the schema is refused before anything is saved. When
/// kun refuses it the person is told at once and it is not kept; any other failure keeps it for the retries.
///
/// # Errors
/// [`TaskError::Invalid`] for a bad receipt, [`TaskError::Refused`] when kun says no, [`TaskError::Local`] when it
/// cannot be saved.
pub async fn deliver(api: &impl Api, dir: &Path, mut receipt: Receipt, now: u64) -> Result<Delivery, TaskError> {
    receipt.validate().map_err(TaskError::Invalid)?;
    let id = receipt.receipt_id.get_or_insert_with(|| new_receipt_id(&receipt.id)).clone();
    let pending = Pending { receipt, saved_at: now, attempts: 0, next_try: now, error: None, refused: None };
    write(dir, &pending)?;
    match attempt(api, dir, pending, now).await {
        Outcome::Posted => Ok(Delivery::Posted),
        Outcome::Transient(why) => Ok(Delivery::Queued(why)),
        Outcome::Refused(why) => {
            remove(dir, &id);
            Err(TaskError::Refused(why))
        }
    }
}

/// Tries every receipt that is due (all of them with `force`, refused ones included). Returns how many remain.
pub async fn flush(api: &impl Api, dir: &Path, now: u64, force: bool) -> usize {
    for mut p in list(dir) {
        let due = force || (p.refused.is_none() && p.next_try <= now);
        if !due || p.receipt.receipt_id.is_none() {
            continue;
        }
        if force {
            p.refused = None;
        }
        attempt(api, dir, p, now).await;
    }
    list(dir).len()
}

#[cfg(test)]
#[path = "outbox_test.rs"]
mod tests;
