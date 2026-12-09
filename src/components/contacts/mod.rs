//! contacts — the company mailboxes' address books inside the app, over `CardDAV` on Namecheap
//! Private Email (`SabreDAV` at dav.privateemail.com). The Contacts screen (office breadcrumb)
//! lists, adds and removes them, and the same books feed the autocomplete of the mail composer and
//! of the calendar's guests; "add to contacts" in the mail reader writes to them.
//!
//! No password lives here: the mailbox's own login is read from the OS credential store, where the
//! messages feature keeps it (`mail/<address>`), and never reaches JS. Each mailbox's contacts are kept
//! in memory for ten minutes. Every network call has a timeout and every failure is a stable code
//! (see `model::ConError`).

mod actions;
mod cache;
mod card;
pub mod model;
mod search;
pub mod service;
pub mod wire;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("contacts").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
