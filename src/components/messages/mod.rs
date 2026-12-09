//! messages — the company mailboxes inside the app: hi@databayt.org (general and support) and
//! sales@databayt.org, on Namecheap Private Email (IMAP and SMTP over implicit TLS).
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
pub mod clean;
mod drafts;
pub mod files;
pub mod imap;
mod error;
mod lease;
mod merge;
pub mod model;
mod outgoing;
pub mod parse;
mod roles;
mod sealed;
pub mod search;
pub mod service;
mod session;
mod sizes;
pub mod smtp;
mod text;
mod threads;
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
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
