//! mail — the company mailboxes inside the app: hi@databayt.org (general and support) and
//! sales@databayt.org, on Namecheap Private Email (IMAP and SMTP over implicit TLS).
//!
//! Self-serve: a person connects a mailbox with its password inside the app. The password is
//! checked by an IMAP LOGIN, then kept in the OS credential store under `mail/<address>`; it never
//! reaches JS again. Nothing here logs a password or a message. Every network call has a timeout
//! and every failure is a stable code (see `model::MailError`).

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[path = "imap.rs"]
pub mod imap;
#[path = "model.rs"]
pub mod model;
#[path = "parse.rs"]
pub mod parse;
#[path = "service.rs"]
pub mod service;
#[path = "smtp.rs"]
pub mod smtp;

use crate::profile::OsStore;
use imap::RealImap;
use model::{Folder, MailAccount, MailError, MailMessage, MailPage, SendOutcome, SendRequest};
use smtp::RealSmtp;

/// The two mailboxes and whether each is connected on this computer.
#[tauri::command]
#[must_use]
pub fn accounts() -> Vec<MailAccount> {
    service::accounts(&OsStore)
}

/// Checks the password with an IMAP LOGIN and keeps it in the credential store.
///
/// # Errors
/// `bad_address`, `bad_password`, `unreachable`, `store`.
#[tauri::command]
pub async fn connect(address: String, password: String) -> Result<(), MailError> {
    service::connect(&OsStore, &RealImap, &address, &password).await
}

/// Forgets the mailbox's password.
///
/// # Errors
/// `bad_address`, `store`.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)] // Tauri hands owned arguments
pub fn disconnect(address: String) -> Result<(), MailError> {
    service::disconnect(&OsStore, &address)
}

/// A page (50) of INBOX or Sent, newest first.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
pub async fn list(address: String, folder: Folder, page: u32) -> Result<MailPage, MailError> {
    service::list(&OsStore, &RealImap, &address, folder, page).await
}

/// One message as text, with its attachments' names; marks it read.
///
/// # Errors
/// `not_connected`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
pub async fn read(address: String, folder: Folder, uid: u32) -> Result<MailMessage, MailError> {
    service::read(&OsStore, &RealImap, &address, folder, uid).await
}

/// Sends as the mailbox and files a copy in Sent. `in_reply_to` is an INBOX uid.
///
/// # Errors
/// `not_connected`, `bad_address`, `empty`, `too_large`, `bad_password`, `unreachable`, `rejected`.
#[tauri::command]
pub async fn send(
    address: String,
    to: Vec<String>,
    cc: Vec<String>,
    subject: String,
    body: String,
    in_reply_to: Option<u32>,
) -> Result<SendOutcome, MailError> {
    let req = SendRequest { address, to, cc, subject, body, in_reply_to };
    service::send(&OsStore, &RealImap, &RealSmtp, &req).await
}

/// Unseen mail across the connected mailboxes (a cheap STATUS each), for the dot.
#[tauri::command]
pub async fn unread() -> u32 {
    service::unread(&OsStore, &RealImap).await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("mail")
        .invoke_handler(tauri::generate_handler![accounts, connect, disconnect, list, read, send, unread])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
