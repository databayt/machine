use std::{
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError, atomic::{AtomicBool, Ordering}},
    time::Duration,
};

use walkdir::WalkDir;

use super::fold::cmp16;
use crate::ttl::Ttl;

/// The most pages kept of one repository, and the most folders looked at to find them.
const MAX_ROUTES: usize = 2000;

const MAX_DIRS: usize = 20_000;

/// How deep below `src/app` a page may sit.
const MAX_DEPTH: usize = 10;

// ---- the cache that never makes a keystroke wait -------------------------------------------------

/// A value kept fresh for a while, then served old while a new one is fetched behind it. Memory only: nothing is
/// written to disk (school names stay out of the cache folder).
pub struct Warm<K, V> {
    fresh: Ttl<K, V>,
    last: Mutex<Option<(K, V)>>,
    busy: AtomicBool,
}

impl<K: PartialEq + Clone + Send + 'static, V: Clone + Send + 'static> Warm<K, V> {
    #[must_use]
    pub const fn new(ttl: Duration) -> Self {
        Self { fresh: Ttl::new(ttl), last: Mutex::new(None), busy: AtomicBool::new(false) }
    }

    /// What is known for `key` now: the fresh value, else the last one (any age), else none. A missing or old value
    /// starts `fill` on a thread of its own (one at a time); a fill that gives none changes nothing.
    pub fn get(&'static self, key: &K, fill: impl FnOnce() -> Option<V> + Send + 'static) -> Option<V> {
        if let Ok(v) = self.fresh.try_get_or_compute(key, false, || Err::<V, ()>(())) {
            return Some(v);
        }
        let old = self.last.lock().unwrap_or_else(PoisonError::into_inner).as_ref().filter(|(k, _)| k == key).map(|(_, v)| v.clone());
        if self.busy.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_ok() {
            let key = key.clone();
            let generation = self.fresh.generation();
            let started = std::thread::Builder::new().name("intent-fill".to_owned()).spawn(move || {
                if let Some(v) = fill() {
                    self.fresh.put_if(generation, &key, v.clone());
                    *self.last.lock().unwrap_or_else(PoisonError::into_inner) = Some((key, v));
                }
                self.busy.store(false, Ordering::SeqCst);
            });
            if started.is_err() {
                self.busy.store(false, Ordering::SeqCst);
            }
        }
        old
    }
}

static REPOS: Warm<(), Vec<(String, PathBuf)>> = Warm::new(Duration::from_secs(30));

static ROUTES: Warm<PathBuf, Vec<String>> = Warm::new(Duration::from_mins(1));

static SCHOOLS: Warm<(), Vec<String>> = Warm::new(Duration::from_mins(2));

/// The repositories cloned on this computer: name and folder. One disk read per refresh, never one per keystroke.
fn repo_dirs() -> Vec<(String, PathBuf)> {
    REPOS
        .get(&(), || Some(crate::repos::local_dirs().into_iter().filter_map(|p| Some((p.file_name()?.to_string_lossy().into_owned(), p))).collect()))
        .unwrap_or_default()
}

/// The clones' names, from the cache.
#[must_use]
pub fn repo_names() -> Vec<String> {
    repo_dirs().into_iter().map(|(name, _)| name).collect()
}

/// The pages of a repository, from the cache (the folder is found in the cached clones too).
#[must_use]
pub fn routes_of(repo: &str) -> Vec<String> {
    let Some(dir) = repo_dirs().into_iter().find(|(name, _)| name == repo).map(|(_, dir)| dir) else { return Vec::new() };
    let walk = dir.clone();
    ROUTES.get(&dir, move || Some(walk_routes(&walk))).unwrap_or_default()
}

/// The names of the open schools of the sales pipeline, from the cache. Only for a profile with the sales department.
#[must_use]
pub fn schools() -> Vec<String> {
    SCHOOLS
        .get(&(), || {
            let rows = tauri::async_runtime::block_on(crate::sales::open_companies()).ok()?;
            Some(rows.into_iter().map(|c| c.name).filter(|n| !n.trim().is_empty()).collect())
        })
        .unwrap_or_default()
}

/// The pages of a repository: `src/app/**/page.tsx` as routes. `[lang]`, a tenant's `s/[subdomain]` and route groups `(x)` are dropped; a route with
/// another dynamic part (`[id]`), a parallel slot (`@x`) or a private folder (`_x`) is not a page to name. `node_modules`
/// and hidden folders are skipped, links are not followed, and the walk stops at a fixed size. Lately changed first, then short routes, no repeats.
#[must_use]
pub fn walk_routes(repo: &Path) -> Vec<String> {
    let app = repo.join("src").join("app");
    let skip = |name: &str| name == "node_modules" || name.starts_with('.');
    // The day a page last changed: what was worked on lately is what a person is likely to mean. Days, so that a fresh
    // clone (every file the same minute) falls back to the plain order.
    let day = |e: &walkdir::DirEntry| {
        let t = e.metadata().ok().and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok());
        t.map_or(0, |t| t.as_secs() / 86_400)
    };
    let mut out: Vec<(u64, String)> = Vec::new();
    let walker = WalkDir::new(&app).max_depth(MAX_DEPTH).sort_by_file_name().into_iter().filter_entry(|e| e.depth() == 0 || !skip(&e.file_name().to_string_lossy()));
    for (seen, entry) in walker.filter_map(Result::ok).enumerate() {
        if seen >= MAX_DIRS || out.len() >= MAX_ROUTES {
            break;
        }
        if !entry.file_type().is_file() || entry.file_name() != "page.tsx" {
            continue;
        }
        let Ok(rel) = entry.path().parent().unwrap_or(&app).strip_prefix(&app) else { continue };
        let mut parts: Vec<String> = Vec::new();
        let mut is_page = true;
        for c in rel.components() {
            let s = c.as_os_str().to_string_lossy();
            if s == "[lang]" || (s.starts_with('(') && s.ends_with(')')) {
                continue;
            }
            // A school's own site (`s/[subdomain]/attendance`) is named by its pages: the tenant part is not typed.
            if s == "[subdomain]" {
                parts.clear();
                continue;
            }
            if s.contains('[') || s.starts_with('@') || s.starts_with('_') {
                is_page = false;
                break;
            }
            parts.push(s.into_owned());
        }
        if is_page {
            out.push((day(&entry), format!("/{}", parts.join("/"))));
        }
    }
    out.sort_by(|(da, a), (db, b)| db.cmp(da).then_with(|| a.matches('/').count().cmp(&b.matches('/').count())).then_with(|| cmp16(a, b)));
    let mut seen = std::collections::HashSet::new();
    out.into_iter().map(|(_, r)| r).filter(|r| seen.insert(r.clone())).collect()
}

// ---- building the options -------------------------------------------------------------------------

/// What the options are made from. Every list may be empty: that is a source that gave nothing.
#[derive(Debug, Clone, Default)]
pub struct Sources {
    /// Names of the repositories on this computer.
    pub repos: Vec<String>,
    /// The pack's own repositories, offered first.
    pub pack_repos: Vec<String>,
    /// The repository in play (selected, or named in the text), and its pages.
    pub repo: Option<String>,
    pub routes: Vec<String>,
    pub schools: Vec<String>,
}
