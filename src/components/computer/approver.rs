//! Who says yes. The decision is a person's, made in a dialog inside Kun (a later wave); the gate only asks.

use std::{future::Future, pin::Pin};

use super::{backend::AppInfo, risk::Reason};

/// What the person is asked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Ask {
    Access { apps: Vec<AppInfo>, reason: String, clipboard_read: bool, clipboard_write: bool, system_combos: bool, provider: String },
    FullControl { reason: String, provider: String },
    /// One action that sends, deletes, pays or cannot be undone. `quote` is the button's name, the text or the keys.
    Action { app: AppInfo, reason: Reason, quote: String, provider: String },
}

/// `Ok(())` is a yes; `Err(sentence)` is a no, with the sentence the agent reads.
pub(super) type Decision = Result<(), String>;

pub(super) type Pending<'a> = Pin<Box<dyn Future<Output = Decision> + Send + 'a>>;

pub(super) trait Approver: Send + Sync {
    fn decide(&self, ask: Ask) -> Pending<'_>;
}

/// The approver until the dialog exists: it refuses, and says why.
#[derive(Debug, Default)]
pub(super) struct DenyAll;

impl Approver for DenyAll {
    fn decide(&self, _ask: Ask) -> Pending<'_> {
        Box::pin(async { Err("approval UI not wired yet".to_owned()) })
    }
}
