//! Live producers: a named loop that recomputes a value on an interval and emits `<name>://live` only
//! when the value changed, for as long as someone holds a lease on it.
//!
//! A window grants or renews the lease with [`Live::watch`] (a tiny call, no payload) and the loop runs
//! while the lease is alive; a lapsed lease (window hidden, closed, crashed) ends the loop on its own,
//! and [`Live::stop`] ends it at once. At most one loop runs per name, so two windows share it. The
//! first value of a new loop is always sent; later ones only when they differ from the last one sent.
//!
//! The loop is sequential: compute, maybe send, sleep. A compute that outlasts the interval only
//! stretches the period; two computes never overlap.

use std::{
    collections::HashMap,
    fmt::Write as _,
    future::Future,
    sync::{Arc, LazyLock, Mutex, MutexGuard},
    time::Duration,
};

use serde_json::Value;
use tauri::{AppHandle, Emitter, Runtime};
use tokio::time::Instant;

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// What [`Live::watch`] did.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Watch {
    /// No loop ran for the name: one was started.
    Started,
    /// A loop was running: its lease was extended.
    Renewed,
}

struct Entry {
    /// Tells a loop whether it is still the current one (a stop followed by a watch starts a new loop).
    id: u64,
    until: Instant,
}

#[derive(Default)]
struct Book {
    next: u64,
    loops: HashMap<String, Entry>,
}

#[derive(Default)]
pub struct Live {
    book: Arc<Mutex<Book>>,
}

/// The process-wide registry the features share.
#[must_use]
pub fn live() -> &'static Live {
    static LIVE: LazyLock<Live> = LazyLock::new(Live::default);
    &LIVE
}

impl Live {
    /// Grants or renews the lease on `name` for `lease` from now. If no loop runs for it, starts one
    /// that calls `compute` every `interval` and hands a changed value (and the first one) to `emit`.
    /// `compute` returning `None` sends nothing and keeps the last value. Needs a Tokio runtime.
    pub fn watch<E, C, F>(&self, name: &str, interval: Duration, lease: Duration, emit: E, compute: C) -> Watch
    where
        E: Fn(&Value) + Send + 'static,
        C: Fn() -> F + Send + 'static,
        F: Future<Output = Option<Value>> + Send + 'static,
    {
        let until = Instant::now() + lease;
        let id = {
            let mut book = lock(&self.book);
            if let Some(entry) = book.loops.get_mut(name) {
                entry.until = entry.until.max(until);
                return Watch::Renewed;
            }
            book.next += 1;
            let id = book.next;
            book.loops.insert(name.to_owned(), Entry { id, until });
            id
        };
        let name = name.to_owned();
        let book = Arc::clone(&self.book);
        tokio::spawn(async move {
            let mut last: Option<Value> = None;
            while current(&book, &name, id) {
                if let Some(value) = compute().await
                    && current(&book, &name, id)
                    && last.as_ref() != Some(&value)
                {
                    emit(&value);
                    last = Some(value);
                }
                tokio::time::sleep(interval).await;
            }
        });
        Watch::Started
    }

    /// [`Self::watch`] that emits `<name>://live` to every window of `app`.
    pub fn watch_app<R, C, F>(&self, app: &AppHandle<R>, name: &str, interval: Duration, lease: Duration, compute: C) -> Watch
    where
        R: Runtime,
        C: Fn() -> F + Send + 'static,
        F: Future<Output = Option<Value>> + Send + 'static,
    {
        let app = app.clone();
        let event = format!("{name}://live");
        self.watch(name, interval, lease, move |v| drop(app.emit(&event, v)), compute)
    }

    /// Ends the lease on `name` at once; the loop stops before its next compute or send.
    pub fn stop(&self, name: &str) {
        lock(&self.book).loops.remove(name);
    }

    /// Whether a loop is running for `name`.
    #[must_use]
    pub fn running(&self, name: &str) -> bool {
        lock(&self.book).loops.contains_key(name)
    }
}

/// A live name for a read with parameters (a department, a repo): `base/<part>/<part>`, each part escaped so the name is a valid
/// event name and two different parameter sets never share one. Letters, digits and `-` stay; `_` becomes `__`; anything
/// else becomes `_<hex>_`. The page builds the same name (`liveKey` in `src/lib/live-lease.ts`).
#[must_use]
pub fn key(base: &str, parts: &[&str]) -> String {
    let mut out = base.to_owned();
    for part in parts {
        out.push('/');
        for c in part.chars() {
            match c {
                'a'..='z' | 'A'..='Z' | '0'..='9' | '-' => out.push(c),
                '_' => out.push_str("__"),
                _ => {
                    let _ = write!(out, "_{:x}_", u32::from(c));
                }
            }
        }
    }
    out
}

/// True while loop `id` is the one for `name` and its lease has not lapsed; a lapsed one removes itself.
fn current(book: &Mutex<Book>, name: &str, id: u64) -> bool {
    let mut book = lock(book);
    match book.loops.get(name) {
        Some(e) if e.id == id && Instant::now() < e.until => true,
        Some(e) if e.id == id => {
            book.loops.remove(name);
            false
        }
        _ => false,
    }
}

#[cfg(test)]
#[path = "live_test.rs"]
mod tests;
