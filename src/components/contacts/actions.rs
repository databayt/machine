use std::sync::LazyLock;

use tauri::{Runtime, ipc::Invoke};

use super::{
    model::{ConError, Contact},
    service::{self, Cache},
    wire::RealWire,
};
use crate::profile::OsStore;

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

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![list, search, add, remove]
}
