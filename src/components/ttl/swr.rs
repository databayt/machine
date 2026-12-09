//! Stale-while-revalidate with a snapshot on disk: a cold launch answers from the last run's value
//! at once and recomputes behind it, instead of paying the full cost of a slow probe every time.
//!
//! One slot, keyed, like [`super::Ttl`]. A read is one of three things: **fresh** (in memory, younger
//! than `fresh_for`), **stale** (a value from memory or `<cache dir>/snapshots/<name>.json`, any age
//! up to `max_age`) or a **miss** (nothing to serve: compute inline). A stale read returns at once and
//! starts one background recompute (at most one in flight per `Swr`); when it finishes the value is
//! stored in memory and on disk, and `on_fresh` runs if it differs from what was stored before, so the
//! caller can emit its `<feature>://fresh` event. [`Swr::invalidate`] forgets memory and the file, and
//! a recompute already running will not store its (now stale) answer.

use std::{
    future::Future,
    path::PathBuf,
    sync::{
        Mutex, MutexGuard,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    time::{Duration, SystemTime},
};

use serde::{Serialize, de::DeserializeOwned};

#[path = "swr_disk.rs"]
mod disk;

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// Which computation a caller is asking for: the one a person waits on, or the one behind a stale
/// answer. The background one may do slower, networked work (a `git fetch`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Inline,
    Background,
}

/// Where [`Swr::get`]'s answer came from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Source {
    /// In memory and young enough.
    Fresh,
    /// A snapshot (memory or disk), served while a recompute runs behind it.
    Stale,
    /// Nothing to serve: computed inline.
    Computed,
}

struct Entry<K, V> {
    key: K,
    at: SystemTime,
    value: V,
}

enum Read<V> {
    Fresh(V),
    Stale(V),
    Miss,
}

pub struct Swr<K, V> {
    name: &'static str,
    fresh_for: Duration,
    max_age: Option<Duration>,
    dir: Option<PathBuf>,
    slot: Mutex<Option<Entry<K, V>>>,
    busy: AtomicBool,
    generation: AtomicU64,
    inline: tokio::sync::Mutex<()>,
}

/// Released when the background recompute ends, however it ends.
struct Claim(&'static AtomicBool);

impl Drop for Claim {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

impl<K, V> Swr<K, V>
where
    K: PartialEq + Clone + Serialize + Send + Sync + 'static,
    V: Clone + Serialize + DeserializeOwned + Send + Sync + 'static,
{
    /// `name` is the snapshot's file name (`<name>.json`); a value younger than `fresh_for` is served
    /// without a recompute.
    #[must_use]
    pub const fn new(name: &'static str, fresh_for: Duration) -> Self {
        Self {
            name,
            fresh_for,
            max_age: None,
            dir: None,
            slot: Mutex::new(None),
            busy: AtomicBool::new(false),
            generation: AtomicU64::new(0),
            inline: tokio::sync::Mutex::const_new(()),
        }
    }

    /// A snapshot older than this is not served (it computes inline instead).
    #[must_use]
    pub const fn max_age(mut self, age: Duration) -> Self {
        self.max_age = Some(age);
        self
    }

    /// Keeps the snapshot in `dir` instead of the app's cache folder (tests).
    #[must_use]
    pub fn in_dir(mut self, dir: PathBuf) -> Self {
        self.dir = Some(dir);
        self
    }

    fn age(at: SystemTime) -> Duration {
        SystemTime::now().duration_since(at).unwrap_or(Duration::ZERO)
    }

    fn too_old(&self, at: SystemTime) -> bool {
        self.max_age.is_some_and(|m| Self::age(at) > m)
    }

    fn classify(&self, e: &Entry<K, V>) -> Option<Read<V>> {
        if self.too_old(e.at) {
            None
        } else if Self::age(e.at) < self.fresh_for {
            Some(Read::Fresh(e.value.clone()))
        } else {
            Some(Read::Stale(e.value.clone()))
        }
    }

    fn read(&self, key: &K) -> Read<V> {
        if let Some(e) = lock(&self.slot).as_ref().filter(|e| e.key == *key) {
            return self.classify(e).unwrap_or(Read::Miss);
        }
        // Nothing in memory for this key: the last run's snapshot, if it is for the same key.
        let Some((at, value)) = self.load(key) else {
            return Read::Miss;
        };
        let entry = Entry { key: key.clone(), at, value };
        let read = self.classify(&entry).unwrap_or(Read::Miss);
        let mut slot = lock(&self.slot);
        if slot.is_none() {
            *slot = Some(entry);
        }
        read
    }


    /// Bumped by every [`Self::invalidate`]; read it before a computation and pass it to
    /// [`Self::store_at`] so an answer that was overtaken by an invalidate is dropped.
    #[must_use]
    pub fn generation(&self) -> u64 {
        self.generation.load(Ordering::SeqCst)
    }

    /// Stores `value` in memory and on disk unless an invalidate happened since `generation`.
    /// True when it was stored and differs from what the slot held for this key (or held nothing).
    pub fn store_at(&self, generation: u64, key: &K, value: &V) -> bool {
        let mut slot = lock(&self.slot);
        if self.generation() != generation {
            return false;
        }
        let now = SystemTime::now();
        let changed = match slot.as_ref().filter(|e| e.key == *key) {
            Some(prev) => serde_json::to_value(&prev.value).ok() != serde_json::to_value(value).ok(),
            None => true,
        };
        *slot = Some(Entry { key: key.clone(), at: now, value: value.clone() });
        // Written under the slot lock so an invalidate cannot interleave between the check and the file.
        self.save(key, now, value);
        drop(slot);
        changed
    }

    /// Forgets the value in memory and on disk; a recompute in flight will not store its answer.
    pub fn invalidate(&self) {
        let mut slot = lock(&self.slot);
        self.generation.fetch_add(1, Ordering::SeqCst);
        *slot = None;
        if let Some(path) = self.file() {
            let _ = std::fs::remove_file(path);
        }
    }

    fn claim(&'static self) -> Option<Claim> {
        self.busy
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .ok()
            .map(|_| Claim(&self.busy))
    }

    /// Starts one background recompute after `delay` (nothing if one is already in flight). A success is
    /// stored, and `on_fresh` runs with it when it differs from what was stored. Needs a running Tauri
    /// async runtime.
    pub fn refresh_later<F, Fut, E>(&'static self, key: &K, delay: Duration, compute: F, on_fresh: impl FnOnce(&V) + Send + 'static)
    where
        F: FnOnce(Mode) -> Fut + Send + 'static,
        Fut: Future<Output = Result<V, E>> + Send + 'static,
        E: Send + 'static,
    {
        let Some(claim) = self.claim() else { return };
        let key = key.clone();
        let generation = self.generation();
        tauri::async_runtime::spawn(async move {
            if !delay.is_zero() {
                tokio::time::sleep(delay).await;
            }
            if let Ok(value) = compute(Mode::Background).await
                && self.store_at(generation, &key, &value)
            {
                on_fresh(&value);
            }
            drop(claim);
        });
    }

    /// The value for `key`: fresh from memory, else the snapshot at once with a recompute behind it,
    /// else computed inline. `refresh` skips the reads and computes inline (it still stores).
    ///
    /// # Errors
    /// What an inline `compute` returns; a failed background recompute is dropped.
    pub async fn get<F, Fut, E>(&'static self, key: &K, refresh: bool, compute: F, on_fresh: impl FnOnce(&V) + Send + 'static) -> Result<(V, Source), E>
    where
        F: Fn(Mode) -> Fut + Clone + Send + 'static,
        Fut: Future<Output = Result<V, E>> + Send + 'static,
        E: Send + 'static,
    {
        if !refresh {
            match self.read(key) {
                Read::Fresh(v) => return Ok((v, Source::Fresh)),
                Read::Stale(v) => {
                    let c = compute.clone();
                    self.refresh_later(key, Duration::ZERO, c, on_fresh);
                    return Ok((v, Source::Stale));
                }
                Read::Miss => {}
            }
        }
        // Callers that miss together share one computation.
        let _inline = self.inline.lock().await;
        if !refresh && let Read::Fresh(v) = self.read(key) {
            return Ok((v, Source::Fresh));
        }
        let generation = self.generation();
        let value = compute(Mode::Inline).await?;
        self.store_at(generation, key, &value);
        Ok((value, Source::Computed))
    }
}

#[cfg(test)]
#[path = "swr_test.rs"]
mod tests;
