use tauri::{AppHandle, Runtime, ipc::Invoke};
use tauri_plugin_dialog::DialogExt as _;

use super::{
    cache::{self, CachedPage},
    draftsend::Replace,
    drafts::{Draft, DraftKind, Quoted, draft_of},
    editdraft::{self, EditDraft},
    files, lease,
    merge::{Merged, Part, merge_pages},
    service,
    imap::RealImap,
    model::{
        FolderCount, FolderRole, MailAccount, MailError, MailFolder, MailMessage, MailPage, Picked, SendOutcome, SendRequest, clean_folder,
    },
    pool,
    settings::{self, AccountSettings, MailSettings},
    smtp::RealSmtp,
    triage::{self, TriageItem},
};
use crate::profile::OsStore;

/// The two mailboxes and whether each is connected on this computer.
#[tauri::command(async)]
#[must_use]
fn accounts() -> Vec<MailAccount> {
    service::accounts(&OsStore)
}

/// Checks the password with an IMAP LOGIN and keeps it in the credential store.
///
/// # Errors
/// `bad_address`, `bad_password`, `unreachable`, `store`.
#[tauri::command]
async fn connect(address: String, password: String) -> Result<(), MailError> {
    service::connect(&OsStore, &RealImap, &address, &password).await?;
    pool::forget(&address);
    Ok(())
}

/// Forgets the mailbox's password.
///
/// # Errors
/// `bad_address`, `store`.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)] // Tauri hands owned arguments
fn disconnect(address: String) -> Result<(), MailError> {
    service::disconnect(&OsStore, &address)?;
    pool::forget(&address);
    cache::forget(&address);
    Ok(())
}

/// Every folder of the mailbox, INBOX first, with what each is for.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
async fn folders(address: String) -> Result<Vec<MailFolder>, MailError> {
    let folders = service::folders(&OsStore, &RealImap, &address).await?;
    cache::note_folders(&address, &folders);
    Ok(folders)
}

/// A page (50) of a folder, newest first. `query` is the search box (`from:` `to:` `subject:`
/// `has:attachment` `after:` `before:` and free text).
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
async fn list(address: String, folder: String, page: u32, query: Option<String>) -> Result<MailPage, MailError> {
    let rows = service::list(&OsStore, &RealImap, &address, &folder, page, query.as_deref()).await?;
    cache::note_list(&address, &folder, page, query.as_deref(), &rows);
    Ok(rows)
}

/// One message as text and cleaned HTML, with its attachments; marks it read. Remote images stay
/// blocked unless `allow_remote`. With `peek` the message is not marked read (for prefetching bodies).
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
async fn read(address: String, folder: String, uid: u32, allow_remote: bool, peek: Option<bool>) -> Result<MailMessage, MailError> {
    service::read(&OsStore, &RealImap, &address, &folder, uid, allow_remote, peek.unwrap_or(false)).await
}

/// Marks a message read or unread.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
async fn set_seen(address: String, folder: String, uid: u32, seen: bool) -> Result<(), MailError> {
    service::set_seen(&OsStore, &RealImap, &address, &folder, uid, seen).await
}

/// Moves a message to the folder with role `to` (`trash`, `archive`, `junk`, `inbox`).
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
async fn move_to(address: String, folder: String, uid: u32, to: FolderRole) -> Result<(), MailError> {
    service::move_to(&OsStore, &RealImap, &address, &folder, uid, to).await
}

/// Deletes a message for good (the page offers it inside Trash).
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
async fn delete(address: String, folder: String, uid: u32) -> Result<(), MailError> {
    service::delete(&OsStore, &RealImap, &address, &folder, uid).await
}

/// Saves one attachment (`part` from `read`) into Downloads and returns the path. The bytes never
/// pass through the page.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
async fn download(address: String, folder: String, uid: u32, part: u32) -> Result<String, MailError> {
    let dir = files::downloads_dir().ok_or(MailError::Failed)?;
    let path = service::download(&OsStore, &RealImap, &address, &folder, uid, part, &dir).await?;
    Ok(path.to_string_lossy().into_owned())
}

/// Opens the file picker and returns the files chosen (an empty list when it is cancelled). Only
/// these may be attached to a `send`.
///
/// # Errors
/// `failed` when the picker task dies.
#[tauri::command]
async fn attach_pick<R: Runtime>(app: AppHandle<R>) -> Result<Vec<Picked>, MailError> {
    let chosen = tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_files())
        .await
        .map_err(|_| MailError::Failed)?;
    Ok(chosen
        .unwrap_or_default()
        .into_iter()
        .filter_map(|p| p.into_path().ok())
        .filter_map(|p| files::describe(&p, &files::PICKED))
        .collect())
}

/// Sends as the mailbox and files a copy in Sent. `in_reply_to` is a uid in `in_reply_folder`
/// (INBOX when absent); `attachments` are paths from `attach_pick`; `replace` is the server draft being sent.
///
/// # Errors
/// `not_connected`, `bad_address`, `empty`, `too_large`, `bad_password`, `send_password`, `unreachable`, `rejected`, `draft_changed`, `failed`.
#[tauri::command]
#[allow(clippy::too_many_arguments)] // one argument per field of the form
async fn send(
    address: String,
    to: Vec<String>,
    cc: Vec<String>,
    bcc: Option<Vec<String>>,
    reply_to: Option<String>,
    subject: String,
    body: String,
    html: Option<String>,
    in_reply_to: Option<u32>,
    in_reply_folder: Option<String>,
    attachments: Vec<String>,
    replace: Option<Replace>,
) -> Result<SendOutcome, MailError> {
    if let Some(f) = &in_reply_folder {
        clean_folder(f)?;
    }
    let from_name = Some(settings::display_name(&address));
    let req = SendRequest { address, to, cc, bcc: bcc.unwrap_or_default(), reply_to, subject, body, html, from_name, in_reply_to, in_reply_folder, attachments, replace };
    let out = files::load(&req.attachments, &files::PICKED)?;
    service::send(&OsStore, &RealImap, &RealSmtp, &req, &out).await
}

/// Unseen mail across the connected mailboxes (a cheap STATUS each), for the dot.
#[tauri::command]
async fn unread() -> u32 {
    service::unread(&OsStore, &RealImap).await
}

/// `unread_watch` — `on` leases the unseen count: it is read every ten minutes and `unread://live` carries it when it changed.
#[tauri::command]
async fn unread_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    lease::set(&app, on);
}

/// Message and unread counts for every folder of one mailbox, for the sidebar badges.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
async fn counts(address: String) -> Result<Vec<FolderCount>, MailError> {
    let counts = service::counts(&OsStore, &RealImap, &address).await?;
    cache::note_counts(&address, &counts);
    Ok(counts)
}

/// What disk holds for a folder of a mailbox (page 0, and the folders and counts when saved), at once; nothing when it
/// was never saved. The page shows it first and `list` refreshes it.
#[tauri::command(async)]
#[must_use]
#[allow(clippy::needless_pass_by_value)] // Tauri hands owned arguments
fn cached(address: String, folder: String) -> Option<CachedPage> {
    cache::cached(&address, &folder)
}

/// Both mailboxes' sending settings (From name, signature) and whether each is connected.
#[tauri::command(async)]
#[must_use]
fn settings_get() -> Vec<AccountSettings> {
    let connected: Vec<String> = service::accounts(&OsStore).into_iter().filter(|a| a.connected).map(|a| a.address).collect();
    let is = |a: &str| connected.iter().any(|c| c == a);
    match settings::path() {
        Some(p) => settings::all(&p, is),
        None => settings::all(std::path::Path::new(""), is),
    }
}

/// Keeps one mailbox's settings (the signature HTML is cleaned) and returns what was kept.
///
/// # Errors
/// `bad_address`, `too_large`, `failed`.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)] // Tauri hands owned arguments
fn settings_set(address: String, settings: MailSettings) -> Result<MailSettings, MailError> {
    let path = settings::path().ok_or(MailError::Failed)?;
    settings::store(&path, &address, &settings)
}

/// The pages the list read, merged newest first, and the conversations they form.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)] // Tauri hands owned arguments
fn merge(parts: Vec<Part>) -> Merged {
    merge_pages(parts)
}

/// The compose form's start for a reply, a reply to all or a forward of the open message. `own` is the mailbox it is
/// answered from; `stamp` is the message's date as the viewer reads it.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)] // Tauri hands owned arguments
fn draft(kind: DraftKind, message: Quoted, own: String, stamp: String) -> Draft {
    draft_of(kind, &message, &own, &stamp)
}

/// A message of a Drafts folder as the composer's start, with the `replace` that names it on the server (sent back with `send`,
/// which deletes the draft once the mail is out). The message is not marked read.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed` (not a Drafts folder, or no such message).
#[tauri::command]
async fn draft_edit(address: String, folder: String, uid: u32) -> Result<EditDraft, MailError> {
    editdraft::open(&OsStore, &RealImap, &address, &folder, uid).await
}

/// What the mail triage file says about the messages (empty when the computer has none).
#[tauri::command(async)]
#[must_use]
fn triage_items() -> Vec<TriageItem> {
    triage::load()
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        accounts, connect, disconnect, folders, list, read, set_seen, move_to, delete, download, attach_pick, send, unread, unread_watch, counts, cached, settings_get, settings_set, merge, draft, draft_edit, triage_items,
    ]
}
