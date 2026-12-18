//! calendar — the company mailboxes' calendars inside the app, over `CalDAV` on Namecheap Private
//! Email (`SabreDAV` at dav.privateemail.com).
//!
//! No password lives here: the mailbox's own login is read from the OS credential store, where the
//! messages feature keeps it (`mail/<address>`), and never reaches JS. The server does the scheduling
//! (RFC 6638): putting an event with guests mails the invitations, and answering one is a `PARTSTAT`
//! change put back. Every network call has a timeout and every failure is a stable code (see
//! `model::CalError`).

mod actions;
mod answer;
pub(crate) mod civil;
mod columns;
mod draft;
pub mod ics;
mod layout;
pub mod model;
pub mod service;
mod session;
mod span;
mod watch;
pub mod wire;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("calendar")
        .invoke_handler(actions::handler())
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
