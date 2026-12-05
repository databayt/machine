//! A one-slot cache with a time to live, shared by the features whose commands answer from slow
//! probes (git, keychain, a process). One slot, keyed: a different key replaces it.
//!
//! Callers that miss at the same moment share one computation: the first computes, the others wait
//! on the gate and then read what it stored. [`Ttl::invalidate`] drops the slot and also stops any
//! computation already running from storing its (now stale) answer.

#[path = "swr.rs"]
pub mod swr;

use std::{
    sync::{
        Mutex, MutexGuard,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

pub struct Ttl<K, V> {
    slot: Mutex<Option<(K, Instant, V)>>,
    gate: Mutex<()>,
    generation: AtomicU64,
    lifetime: Duration,
}

impl<K: PartialEq + Clone, V: Clone> Ttl<K, V> {
    #[must_use]
    pub const fn new(ttl: Duration) -> Self {
        Self {
            slot: Mutex::new(None),
            gate: Mutex::new(()),
            generation: AtomicU64::new(0),
            lifetime: ttl,
        }
    }

    fn fresh(&self, key: &K) -> Option<V> {
        lock(&self.slot)
            .as_ref()
            .filter(|(k, at, _)| k == key && at.elapsed() < self.lifetime)
            .map(|(_, _, v)| v.clone())
    }

    /// The cached value for `key`, else `compute()` stored for the next caller. `refresh` skips the
    /// read but still stores, so a forced refresh warms the cache. Blocking: call off the UI thread.
    pub fn get_or_compute(&self, key: &K, refresh: bool, compute: impl FnOnce() -> V) -> V {
        if !refresh && let Some(v) = self.fresh(key) {
            return v;
        }
        let _gate = lock(&self.gate);
        // Another caller may have filled the slot while this one waited.
        if !refresh && let Some(v) = self.fresh(key) {
            return v;
        }
        let started = self.generation.load(Ordering::SeqCst);
        let value = compute();
        if self.generation.load(Ordering::SeqCst) == started {
            *lock(&self.slot) = Some((key.clone(), Instant::now(), value.clone()));
        }
        value
    }

    /// [`Self::get_or_compute`] for a computation that can fail: only a success is stored.
    ///
    /// # Errors
    /// What `compute` returns.
    pub fn try_get_or_compute<E>(&self, key: &K, refresh: bool, compute: impl FnOnce() -> Result<V, E>) -> Result<V, E> {
        if !refresh && let Some(v) = self.fresh(key) {
            return Ok(v);
        }
        let _gate = lock(&self.gate);
        if !refresh && let Some(v) = self.fresh(key) {
            return Ok(v);
        }
        let started = self.generation.load(Ordering::SeqCst);
        let value = compute()?;
        if self.generation.load(Ordering::SeqCst) == started {
            *lock(&self.slot) = Some((key.clone(), Instant::now(), value.clone()));
        }
        Ok(value)
    }

    /// Bumped by every [`Self::invalidate`].
    #[must_use]
    pub fn generation(&self) -> u64 {
        self.generation.load(Ordering::SeqCst)
    }

    /// Stores `value` without taking the gate (a background gathering that ran beside the callers),
    /// unless an invalidate happened since `generation`.
    pub fn put_if(&self, generation: u64, key: &K, value: V) {
        let mut slot = lock(&self.slot);
        if self.generation() == generation {
            *slot = Some((key.clone(), Instant::now(), value));
        }
    }

    /// Forgets the slot; a computation in flight will not store its answer.
    pub fn invalidate(&self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        *lock(&self.slot) = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn caches_then_invalidates() {
        let c: Ttl<u8, u32> = Ttl::new(Duration::from_secs(60));
        assert_eq!(c.get_or_compute(&1, false, || 10), 10);
        assert_eq!(c.get_or_compute(&1, false, || 20), 10);
        assert_eq!(c.get_or_compute(&2, false, || 30), 30);
        assert_eq!(c.get_or_compute(&2, true, || 40), 40);
        assert_eq!(c.get_or_compute(&2, false, || 50), 40);
        c.invalidate();
        assert_eq!(c.get_or_compute(&2, false, || 60), 60);
    }

    #[test]
    fn expires() {
        let c: Ttl<u8, u32> = Ttl::new(Duration::ZERO);
        assert_eq!(c.get_or_compute(&1, false, || 1), 1);
        assert_eq!(c.get_or_compute(&1, false, || 2), 2);
    }
}
