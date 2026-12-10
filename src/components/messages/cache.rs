//! The last list the page saw, on disk: `mail-cache/<hash of address+folder>.json` in the app's data folder. The mailbox
//! opens from it at once and the network fills in behind. Written after a successful `list` (page 0, no search), `folders`
//! and `counts`; warmed at startup for every connected mailbox; deleted with the mailbox's disconnect. A cache that cannot
//! be read or written is just a miss: nothing here ever fails a command.

use std::{
    fmt::Write as _,
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use sha2::{Digest as _, Sha256};
use ts_rs::TS;

use super::{
    imap::RealImap,
    model::{FolderCount, MAILBOXES, MailError, MailFolder, MailPage, clean_folder, mailbox},
    service,
};
use crate::profile::OsStore;

/// What the page gets from disk for one mailbox folder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "messages/types.ts")]
pub struct CachedPage {
    /// Page 0 of the folder, as `list` answered it.
    pub rows: MailPage,
    /// The mailbox's folders, when they were saved.
    pub folders: Option<Vec<MailFolder>>,
    /// The mailbox's folder counts, when they were saved.
    pub counts: Option<Vec<FolderCount>>,
    /// Unix milliseconds of the last write.
    #[ts(type = "number")]
    pub saved_at: u64,
}

/// The file's content: a folder's rows, and (in the INBOX file) the mailbox's folders and counts.
#[derive(Debug, Default, Serialize, Deserialize)]
struct Stored {
    rows: Option<MailPage>,
    folders: Option<Vec<MailFolder>>,
    counts: Option<Vec<FolderCount>>,
    saved_at: u64,
}

/// One writer at a time: a write reads the file, changes one part and puts it back.
static WRITING: Mutex<()> = Mutex::new(());

/// The app's data folder (`org.databayt.machine`), where the cache and the mail settings live.
pub(super) fn root() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join("org.databayt.machine"))
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
}

fn hex(text: &str, bytes: usize) -> String {
    Sha256::digest(text.as_bytes()).iter().take(bytes).fold(String::new(), |mut out, b| {
        let _ = write!(out, "{b:02x}");
        out
    })
}

/// `<address hash>-<address+folder hash>.json`: the first half lets a disconnect find every file of one mailbox.
fn file_name(address: &str, folder: &str) -> String {
    let a = address.trim().to_ascii_lowercase();
    format!("{}-{}.json", hex(&a, 6), hex(&format!("{a}\0{folder}"), 12))
}

/// Writes `bytes` to `path` through a sibling temp file and a rename, so a reader never sees half a file.
pub(super) fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path).inspect_err(|_| {
        let _ = fs::remove_file(&tmp);
    })
}

fn read(path: &Path) -> Option<Stored> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

fn update(dir: &Path, address: &str, folder: &str, change: impl FnOnce(&mut Stored)) {
    let _guard = WRITING.lock().unwrap_or_else(PoisonError::into_inner);
    let path = dir.join(file_name(address, folder));
    let mut stored = read(&path).unwrap_or_default();
    change(&mut stored);
    stored.saved_at = now_ms();
    match serde_json::to_vec(&stored) {
        Ok(bytes) => {
            if let Err(e) = write_atomic(&path, &bytes) {
                tracing::debug!("mail cache: could not write {}: {e}", path.display());
            }
        }
        Err(e) => tracing::debug!("mail cache: could not encode: {e}"),
    }
}

/// Keeps page 0 of `folder`.
pub fn save_rows(dir: &Path, address: &str, folder: &str, page: &MailPage) {
    update(dir, address, folder, |s| s.rows = Some(page.clone()));
}

/// Keeps the mailbox's folders (in the INBOX file, which every mailbox has).
pub fn save_folders(dir: &Path, address: &str, folders: &[MailFolder]) {
    update(dir, address, "INBOX", |s| s.folders = Some(folders.to_vec()));
}

/// Keeps the mailbox's folder counts (in the INBOX file).
pub fn save_counts(dir: &Path, address: &str, counts: &[FolderCount]) {
    update(dir, address, "INBOX", |s| s.counts = Some(counts.to_vec()));
}

/// What disk holds for the folder, or nothing when it was never saved (or is unreadable).
#[must_use]
pub fn load(dir: &Path, address: &str, folder: &str) -> Option<CachedPage> {
    let own = read(&dir.join(file_name(address, folder)))?;
    let rows = own.rows?;
    let inbox = if folder == "INBOX" { None } else { read(&dir.join(file_name(address, "INBOX"))) };
    Some(CachedPage {
        rows,
        folders: own.folders.or_else(|| inbox.as_ref().and_then(|i| i.folders.clone())),
        counts: own.counts.or_else(|| inbox.and_then(|i| i.counts)),
        saved_at: own.saved_at,
    })
}

/// Deletes every file of one mailbox.
pub fn remove(dir: &Path, address: &str) {
    let _guard = WRITING.lock().unwrap_or_else(PoisonError::into_inner);
    let prefix = format!("{}-", hex(&address.trim().to_ascii_lowercase(), 6));
    let Ok(entries) = fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        if e.file_name().to_string_lossy().starts_with(&prefix) {
            let _ = fs::remove_file(e.path());
        }
    }
}

fn spawn_write(job: impl FnOnce(&Path) + Send + 'static) {
    let Some(dir) = root().map(|r| r.join("mail-cache")) else { return };
    drop(tauri::async_runtime::spawn_blocking(move || job(&dir)));
}

/// After a successful `list`: page 0 without a search is the cache.
pub(super) fn note_list(address: &str, folder: &str, page: u32, query: Option<&str>, rows: &MailPage) {
    if page != 0 || query.is_some_and(|q| !q.trim().is_empty()) {
        return;
    }
    let (address, folder, rows) = (address.to_owned(), folder.to_owned(), rows.clone());
    spawn_write(move |dir| save_rows(dir, &address, &folder, &rows));
}

pub(super) fn note_folders(address: &str, folders: &[MailFolder]) {
    let (address, folders) = (address.to_owned(), folders.to_vec());
    spawn_write(move |dir| save_folders(dir, &address, &folders));
}

pub(super) fn note_counts(address: &str, counts: &[FolderCount]) {
    let (address, counts) = (address.to_owned(), counts.to_vec());
    spawn_write(move |dir| save_counts(dir, &address, &counts));
}

/// A disconnected mailbox leaves nothing behind.
pub(super) fn forget(address: &str) {
    let address = address.to_owned();
    spawn_write(move |dir| remove(dir, &address));
}

/// The command: what disk holds for `folder` of `address`.
pub(super) fn cached(address: &str, folder: &str) -> Option<CachedPage> {
    let m = mailbox(address).ok()?;
    let folder = clean_folder(folder).ok()?;
    load(&root()?.join("mail-cache"), m.address, &folder)
}

/// At startup: the inbox, folders and counts of every connected mailbox, one mailbox after the other. Failures are only
/// a cache that stays cold.
pub async fn warm() {
    for m in &MAILBOXES {
        if service::creds(&OsStore, m.address).is_err() {
            continue;
        }
        let imap = RealImap;
        let rows: Result<MailPage, MailError> = service::list(&OsStore, &imap, m.address, "INBOX", 0, None).await;
        if let Ok(rows) = rows {
            note_list(m.address, "INBOX", 0, None, &rows);
        }
        if let Ok(f) = service::folders(&OsStore, &imap, m.address).await {
            note_folders(m.address, &f);
        }
        if let Ok(c) = service::counts(&OsStore, &imap, m.address).await {
            note_counts(m.address, &c);
        }
    }
}
