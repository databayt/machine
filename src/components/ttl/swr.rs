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
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde::{Serialize, de::DeserializeOwned};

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

    fn file(&self) -> Option<PathBuf> {
        let dir = self.dir.clone().or_else(|| {
            dirs::cache_dir().map(|d| d.join("org.databayt.machine").join("snapshots"))
        })?;
        Some(dir.join(format!("{}.json", self.name)))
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

    fn load(&self, key: &K) -> Option<(SystemTime, V)> {
        let path = self.file()?;
        let text = std::fs::read_to_string(&path).ok()?;
        let parsed: Option<(SystemTime, V)> = (|| {
            let doc: serde_json::Value = serde_json::from_str(&text).ok()?;
            if doc.get("key")? != &serde_json::to_value(key).ok()? {
                return None;
            }
            let secs = doc.get("at")?.as_u64()?;
            let value = serde_json::from_value(doc.get("value")?.clone()).ok()?;
            Some((UNIX_EPOCH + Duration::from_secs(secs), value))
        })();
        if parsed.is_none() {
            // An unreadable snapshot (an older shape) is dropped; a snapshot for another key is left.
            let other_key = serde_json::from_str::<serde_json::Value>(&text)
                .ok()
                .and_then(|d| d.get("key").cloned())
                .is_some_and(|k| Some(k) != serde_json::to_value(key).ok());
            if !other_key {
                let _ = std::fs::remove_file(&path);
            }
        }
        parsed
    }

    fn save(&self, key: &K, at: SystemTime, value: &V) {
        let Some(path) = self.file() else { return };
        let (Ok(key), Ok(value)) = (serde_json::to_value(key), serde_json::to_value(value)) else {
            return;
        };
        let secs = at.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs());
        let doc = serde_json::json!({ "key": key, "at": secs, "value": value });
        let Some(dir) = path.parent() else { return };
        let write = || -> std::io::Result<()> {
            std::fs::create_dir_all(dir)?;
            let tmp = path.with_extension("json.tmp");
            std::fs::write(&tmp, doc.to_string())?;
            std::fs::rename(&tmp, &path)
        };
        if let Err(e) = write() {
            tracing::debug!("snapshot {} not saved: {e}", self.name);
        }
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
mod tests {
    use std::sync::{
        Arc,
        atomic::{AtomicU32, AtomicUsize},
    };

    use super::*;

    type Cache = Swr<String, u32>;

    fn leak(dir: &std::path::Path, fresh_for: Duration) -> &'static Cache {
        Box::leak(Box::new(Swr::new("probe", fresh_for).in_dir(dir.to_path_buf())))
    }

    fn key() -> String {
        "k".to_owned()
    }

    async fn wait_for(cond: impl Fn() -> bool) {
        for _ in 0..200 {
            if cond() {
                return;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
        panic!("condition not reached");
    }

    fn on_disk(dir: &std::path::Path) -> Option<serde_json::Value> {
        let text = std::fs::read_to_string(dir.join("probe.json")).ok()?;
        serde_json::from_str::<serde_json::Value>(&text).ok()?.get("value").cloned()
    }

    #[tokio::test]
    async fn no_snapshot_computes_inline_and_writes_the_file() {
        let tmp = tempfile::tempdir().unwrap();
        let c = leak(tmp.path(), Duration::from_secs(60));
        let (v, src) = c.get(&key(), false, |_| async { Ok::<_, ()>(7) }, |_| {}).await.unwrap();
        assert_eq!((v, src), (7, Source::Computed));
        assert_eq!(on_disk(tmp.path()), Some(serde_json::json!(7)));
        let (v, src) = c.get(&key(), false, |_| async { Ok::<_, ()>(8) }, |_| {}).await.unwrap();
        assert_eq!((v, src), (7, Source::Fresh));
    }

    #[tokio::test]
    async fn serves_the_snapshot_then_stores_the_recompute_and_says_so() {
        let tmp = tempfile::tempdir().unwrap();
        // The last run left 1 on disk.
        let last_run = leak(tmp.path(), Duration::ZERO);
        assert!(last_run.store_at(last_run.generation(), &key(), &1));
        // A cold launch: a new cache over the same folder, nothing in memory.
        let c = leak(tmp.path(), Duration::ZERO);
        let fired = Arc::new(AtomicU32::new(0));
        let f = fired.clone();
        let (v, src) = c
            .get(&key(), false, |m| async move { assert_eq!(m, Mode::Background); Ok::<_, ()>(2) }, move |v| f.store(*v, Ordering::SeqCst))
            .await
            .unwrap();
        assert_eq!((v, src), (1, Source::Stale));
        wait_for(|| fired.load(Ordering::SeqCst) == 2).await;
        assert_eq!(on_disk(tmp.path()), Some(serde_json::json!(2)));
        let (v, _) = c.get(&key(), false, |_| async { Ok::<_, ()>(3) }, |_| {}).await.unwrap();
        assert_eq!(v, 2);
    }

    #[tokio::test]
    async fn an_unchanged_recompute_does_not_fire() {
        let tmp = tempfile::tempdir().unwrap();
        let c = leak(tmp.path(), Duration::ZERO);
        c.store_at(c.generation(), &key(), &5);
        let ran = Arc::new(AtomicUsize::new(0));
        let r = ran.clone();
        let fired = Arc::new(AtomicUsize::new(0));
        let f = fired.clone();
        c.get(&key(), false, move |_| { r.fetch_add(1, Ordering::SeqCst); async { Ok::<_, ()>(5) } }, move |_| { f.fetch_add(1, Ordering::SeqCst); })
            .await
            .unwrap();
        wait_for(|| ran.load(Ordering::SeqCst) == 1 && !c.busy.load(Ordering::SeqCst)).await;
        assert_eq!(fired.load(Ordering::SeqCst), 0);
    }

    #[tokio::test]
    async fn one_recompute_at_a_time() {
        let tmp = tempfile::tempdir().unwrap();
        let c = leak(tmp.path(), Duration::ZERO);
        c.store_at(c.generation(), &key(), &1);
        let ran = Arc::new(AtomicUsize::new(0));
        for _ in 0..3 {
            let r = ran.clone();
            c.get(&key(), false, move |_| { r.fetch_add(1, Ordering::SeqCst); async { tokio::time::sleep(Duration::from_millis(100)).await; Ok::<_, ()>(2) } }, |_| {})
                .await
                .unwrap();
        }
        wait_for(|| !c.busy.load(Ordering::SeqCst)).await;
        assert_eq!(ran.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn invalidate_deletes_the_file_and_drops_a_recompute_in_flight() {
        let tmp = tempfile::tempdir().unwrap();
        let c = leak(tmp.path(), Duration::ZERO);
        c.store_at(c.generation(), &key(), &1);
        assert!(on_disk(tmp.path()).is_some());
        c.get(&key(), false, |_| async { tokio::time::sleep(Duration::from_millis(100)).await; Ok::<_, ()>(2) }, |_| {})
            .await
            .unwrap();
        c.invalidate();
        assert!(on_disk(tmp.path()).is_none());
        wait_for(|| !c.busy.load(Ordering::SeqCst)).await;
        assert!(on_disk(tmp.path()).is_none(), "the overtaken recompute must not write the file back");
        let (v, src) = c.get(&key(), false, |_| async { Ok::<_, ()>(9) }, |_| {}).await.unwrap();
        assert_eq!((v, src), (9, Source::Computed));
    }

    #[tokio::test]
    async fn another_key_or_an_old_snapshot_is_not_served() {
        let tmp = tempfile::tempdir().unwrap();
        let c = leak(tmp.path(), Duration::ZERO);
        c.store_at(c.generation(), &key(), &1);
        let other = leak(tmp.path(), Duration::ZERO);
        let (v, src) = other.get(&"other".to_owned(), false, |_| async { Ok::<_, ()>(4) }, |_| {}).await.unwrap();
        assert_eq!((v, src), (4, Source::Computed));
        // 100 seconds old against a 10 second limit.
        let doc = serde_json::json!({ "key": "k", "at": 1, "value": 1 });
        std::fs::write(tmp.path().join("probe.json"), doc.to_string()).unwrap();
        let old: &'static Cache = Box::leak(Box::new(Swr::new("probe", Duration::ZERO).max_age(Duration::from_secs(10)).in_dir(tmp.path().to_path_buf())));
        let (v, src) = old.get(&key(), false, |_| async { Ok::<_, ()>(6) }, |_| {}).await.unwrap();
        assert_eq!((v, src), (6, Source::Computed));
    }

    #[tokio::test]
    async fn an_error_is_not_stored() {
        let tmp = tempfile::tempdir().unwrap();
        let c = leak(tmp.path(), Duration::from_secs(60));
        assert!(c.get(&key(), false, |_| async { Err::<u32, _>("down") }, |_| {}).await.is_err());
        assert!(on_disk(tmp.path()).is_none());
    }
}
