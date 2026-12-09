//! What a run remembers between tool calls: which files the model has read (and when), its todo list and
//! the shells it left running in the background.

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicU64, Ordering},
    },
    time::SystemTime,
};

use serde::{Deserialize, Serialize};

use super::proc::Shell;

pub(super) fn locked<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The files the model has looked at in this run, and each file's modification time when it did. A file that
/// changed since (by anyone) must be read again before it may be overwritten.
#[derive(Default)]
pub struct ReadLedger {
    seen: Mutex<HashMap<PathBuf, SystemTime>>,
}

impl ReadLedger {
    fn key(path: &Path) -> PathBuf {
        std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
    }

    pub fn record(&self, path: &Path, mtime: SystemTime) {
        locked(&self.seen).insert(Self::key(path), mtime);
    }

    #[must_use]
    pub fn get(&self, path: &Path) -> Option<SystemTime> {
        locked(&self.seen).get(&Self::key(path)).copied()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TodoStatus {
    Pending,
    InProgress,
    Completed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Todo {
    pub content: String,
    pub status: TodoStatus,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active_form: Option<String>,
}

#[derive(Default)]
pub struct SessionState {
    pub ledger: ReadLedger,
    pub todos: Mutex<Vec<Todo>>,
    pub shells: Mutex<HashMap<String, Arc<Shell>>>,
    next_shell: AtomicU64,
}

impl SessionState {
    /// A fresh handle for a background shell: `shell_1`, `shell_2`, …
    #[must_use]
    pub fn next_shell_id(&self) -> String {
        format!("shell_{}", self.next_shell.fetch_add(1, Ordering::Relaxed) + 1)
    }
}
