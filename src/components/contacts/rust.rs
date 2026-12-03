//! contacts — the company mailboxes' address books inside the app, over `CardDAV` on Namecheap
//! Private Email (`SabreDAV` at dav.privateemail.com). The Contacts screen (office breadcrumb)
//! lists, adds and removes them, and the same books feed the autocomplete of the mail composer and
//! of the calendar's guests; "add to contacts" in the mail reader writes to them.
//!
//! No password lives here: the mailbox's own login is read from the OS credential store, where the
//! mail feature keeps it (`mail/<address>`), and never reaches JS. Each mailbox's contacts are kept
//! in memory for ten minutes. Every network call has a timeout and every failure is a stable code
//! (see `model::ConError`).

use std::sync::LazyLock;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[path = "model.rs"]
pub mod model;
#[path = "service.rs"]
pub mod service;
#[path = "wire.rs"]
pub mod wire;

use crate::profile::OsStore;
use model::{ConError, Contact};
use service::Cache;
use wire::RealWire;

/// One memory for the app: the lists of the mailboxes read so far.
static CACHE: LazyLock<Cache> = LazyLock::new(Cache::default);

/// Every contact of a mailbox, in all of its address books. Served from memory while the list is
/// younger than ten minutes, unless `force`.
///
/// # Errors
/// `not_connected`, `bad_address`, `bad_password`, `unreachable`, `failed`.
#[tauri::command]
async fn list(address: String, force: Option<bool>) -> Result<Vec<Contact>, ConError> {
    service::list(&OsStore, &RealWire, &CACHE, &address, force.unwrap_or(false)).await
}

/// The best suggestions for a few typed letters, across every mailbox that is connected on this
/// computer. Empty (never an error) when nothing matches or nothing is connected.
#[tauri::command]
async fn search(query: String, limit: Option<usize>) -> Vec<Contact> {
    service::search(&OsStore, &RealWire, &CACHE, &query, limit).await
}

/// Files `name <email>` in the mailbox's first writable address book; an address it already holds
/// is returned as it is.
///
/// # Errors
/// `invalid`, `forbidden`, plus the connection codes.
#[tauri::command]
async fn add(address: String, name: String, email: String) -> Result<Contact, ConError> {
    service::add(&OsStore, &RealWire, &CACHE, &address, &name, &email).await
}

/// Deletes a contact's card from its address book (the contact is the one `list` returned).
///
/// # Errors
/// The connection codes.
#[tauri::command]
async fn remove(contact: Contact) -> Result<(), ConError> {
    service::remove(&OsStore, &RealWire, &CACHE, &contact).await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("contacts").invoke_handler(tauri::generate_handler![list, search, add, remove]).build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
