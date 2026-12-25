//! messages — the company mailboxes inside the app: hi@databayt.org (general and support) and
//! sales@databayt.org, and hi@sajiyah.com for who connects it, on Namecheap Private Email (IMAP and SMTP over implicit TLS).
//!
//! Self-serve: a person connects a mailbox with its password inside the app. The password is
//! checked by an IMAP LOGIN, then kept in the OS credential store under `mail/<address>`; it never
//! reaches JS again. Nothing here logs a password or a message. Every network call has a timeout
//! and every failure is a stable code (see `model::MailError`).


use tauri::{
    Emitter, Runtime,
    plugin::{Builder, TauriPlugin},
};

mod actions;
pub mod cache;
pub mod clean;
mod drafts;
mod draftsend;
mod editdraft;
pub mod files;
pub mod imap;
mod error;
mod lease;
mod merge;
pub mod model;
mod outgoing;
mod outhtml;
mod pool;
pub mod parse;
mod roles;
mod sealed;
pub mod settings;
pub mod search;
pub mod service;
mod session;
mod sizes;
pub mod smtp;
mod text;
mod threads;
mod triage;
pub mod watch;
mod wire;

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("messages")
        .invoke_handler(actions::handler())
        .setup(|app, _api| {
            let handle = app.clone();
            watch::set_emitter(move |event, payload| {
                if let Err(e) = handle.emit(event, payload) {
                    tracing::debug!("could not emit {event}: {e}");
                }
            });
            tauri::async_runtime::spawn(watch::supervise());
            // The inbox of every connected mailbox is on disk before the page asks for it; never on the startup path.
            tauri::async_runtime::spawn(cache::warm());
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
#[cfg(test)]
#[path = "upgrade_test.rs"]
mod upgrade_tests;
