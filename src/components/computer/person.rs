//! The person, asked through whatever shows the question (`dive`'s pill). Until something does, every answer is no.

use std::{
    sync::{
        Arc, OnceLock,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};

use tokio::sync::oneshot;

use super::{
    approver::{Approver, Ask, Pending},
    backend::AppInfo,
    risk::Reason,
};

/// How long a question waits. No answer is a no.
pub const ANSWER_IN: Duration = Duration::from_secs(30);

/// How the reason ends when a question ran out, so the pill can tell that from a no.
pub const NO_ANSWER: &str = "the person did not answer";

/// What the person is asked, in the parts a question is made of.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Question {
    /// May Kun use these apps. `more`: also the clipboard or the system's own shortcuts.
    Apps { names: Vec<String>, more: bool },
    /// May Kun use the real pointer and keyboard.
    Screen,
    /// One action that sends, deletes, pays or cannot be undone. `quote`: the button's name, the text or the keys.
    Act { app: String, reason: Reason, quote: String },
}

/// Shows questions to the person.
pub trait Person: Send + Sync {
    /// Shows a question. Dropping the sender without a word is a no.
    fn ask(&self, id: u64, question: Question, answer: oneshot::Sender<bool>);
    /// The question is over: answered, too late, or stopped.
    fn forget(&self, id: u64);
}

/// The approver: one person, known once the pill exists.
#[derive(Clone, Default)]
pub(super) struct Asked {
    person: Arc<OnceLock<Arc<dyn Person>>>,
    count: Arc<AtomicU64>,
}

impl Asked {
    pub(super) fn set(&self, p: Arc<dyn Person>) {
        let _ = self.person.set(p);
    }
}

struct Open(Arc<dyn Person>, u64);

impl Drop for Open {
    fn drop(&mut self) {
        self.0.forget(self.1);
    }
}

fn question(ask: Ask) -> Question {
    let name = |a: AppInfo| a.name;
    match ask {
        Ask::Access { apps, clipboard_read, clipboard_write, system_combos, .. } => Question::Apps { names: apps.into_iter().map(name).collect(), more: clipboard_read || clipboard_write || system_combos },
        Ask::FullControl { .. } => Question::Screen,
        Ask::Action { app, reason, quote, .. } => Question::Act { app: name(app), reason, quote },
    }
}

impl Approver for Asked {
    fn decide(&self, ask: Ask) -> Pending<'_> {
        Box::pin(async move {
            let person = self.person.get().ok_or("approval UI not wired yet")?;
            let id = self.count.fetch_add(1, Ordering::Relaxed);
            let (tx, rx) = oneshot::channel();
            // Dropped with this future too, so Stop takes the question away.
            let _open = Open(Arc::clone(person), id);
            person.ask(id, question(ask), tx);
            match tokio::time::timeout(ANSWER_IN, rx).await {
                Ok(Ok(true)) => Ok(()),
                Ok(_) => Err("the person said no".to_owned()),
                Err(_) => Err(NO_ANSWER.to_owned()),
            }
        })
    }
}

#[cfg(test)]
#[path = "person_test.rs"]
mod tests;
