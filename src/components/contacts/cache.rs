use std::{
    collections::HashMap,
    sync::{Mutex, PoisonError},
    time::{Duration, Instant},
};

use super::model::{CACHE_SECS, Contact};

/// Each mailbox's contacts, kept in memory. One load at a time, so a burst of searches while the
/// first read is still running does not read the books again and again.
pub struct Cache {
    lists: Mutex<HashMap<String, (Instant, Vec<Contact>)>>,
    pub(super) gate: tokio::sync::Mutex<()>,
    ttl: Duration,
}

impl Default for Cache {
    fn default() -> Self {
        Self::with_ttl(Duration::from_secs(CACHE_SECS))
    }
}

impl Cache {
    #[must_use]
    pub fn with_ttl(ttl: Duration) -> Self {
        Self { lists: Mutex::default(), gate: tokio::sync::Mutex::new(()), ttl }
    }

    pub(super) fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<String, (Instant, Vec<Contact>)>> {
        self.lists.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(super) fn fresh(&self, mailbox: &str) -> Option<Vec<Contact>> {
        self.lock().get(mailbox).filter(|(at, _)| at.elapsed() < self.ttl).map(|(_, l)| l.clone())
    }

    /// Whatever is held, however old.
    pub(super) fn any(&self, mailbox: &str) -> Option<Vec<Contact>> {
        self.lock().get(mailbox).map(|(_, l)| l.clone())
    }

    pub(super) fn put(&self, mailbox: &str, list: Vec<Contact>) {
        self.lock().insert(mailbox.to_owned(), (Instant::now(), list));
    }

    pub(super) fn push(&self, mailbox: &str, c: Contact) {
        if let Some((_, list)) = self.lock().get_mut(mailbox) {
            list.push(c);
        }
    }
}
