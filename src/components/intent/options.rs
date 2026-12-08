//! intent — real options for the next detail: repositories on this computer, the pages of one of them, a formula's
//! choices, a category's ready-made values, and the schools of the sales pipeline.
//!
//! Disk walks and the CRM are slow, so a keystroke never waits for them: [`Warm`] answers with what it has (even if old)
//! and refreshes behind it. A source that fails gives no options, never an error, and nothing here logs a text,
//! an option or a name.

use std::{
    path::{Path, PathBuf},
    sync::{
        Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use serde::Serialize;
use walkdir::WalkDir;

use super::{
    fold::{cmp16, words_of},
    read::Categories,
    slots::{Kind, Seen, Slot, options_of},
};
use crate::ttl::Ttl;

/// The most options one answer carries.
pub const MAX_OPTIONS: usize = 3;
/// The most pages kept of one repository, and the most folders looked at to find them.
const MAX_ROUTES: usize = 2000;
const MAX_DIRS: usize = 20_000;
/// How deep below `src/app` a page may sit.
const MAX_DEPTH: usize = 10;

/// One thing the person can pick.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Opt {
    /// The words the pick puts in the text, in the language of the text: they must still be there for it to count.
    pub value: String,
    pub label: String,
    /// The literal text to append ("in hogwarts", «في hogwarts», "for X", «لـ X», or the bare value of a choice).
    pub insert: String,
    /// How many UTF-16 units to take off the end of the text first: the half-typed word this option completes.
    pub replace: usize,
}

/// Words that already lead to a place or a name: the option's own "in" or "for" is left out after one of them.
const LEADS: [&str; 10] = ["in", "on", "at", "to", "for", "of", "في", "على", "الى", "ل"];

/// Whether a folded word is one of [`LEADS`].
pub(super) fn is_lead(norm: &str) -> bool {
    LEADS.iter().any(|l| words_of(l).first().is_some_and(|w| w == norm))
}

/// Whether the text is Arabic: any Arabic letter in it (the page's own test for the language of an ask).
#[must_use]
pub fn is_arabic(text: &str) -> bool {
    text.chars().any(|c| ('\u{600}'..='\u{6ff}').contains(&c))
}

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

/// A candidate before it is ranked: what it is called, and the words in each language.
struct Cand {
    value: String,
    insert: String,
    /// Where it sat in its source: the tie-break.
    order: usize,
}

/// The trailing word being typed, when the text does not end in a space: candidates that start with it come first.
fn partial(text: &str) -> Option<String> {
    let last = super::fold::tokenize(text).pop()?;
    (text[last.bytes.1..].is_empty() && last.norm.chars().count() >= 2).then_some(last.norm)
}

fn rank(cands: Vec<Cand>, typed: &str, seen: &Seen<'_>, max: usize) -> Vec<Opt> {
    let part = partial(typed);
    let toks = super::fold::tokenize(typed);
    let leads = |back: usize| toks.len().checked_sub(back).and_then(|i| toks.get(i)).is_some_and(|t| is_lead(&t.norm));
    let mut keep: Vec<(bool, Cand)> = cands
        .into_iter()
        .filter(|c| {
            let w = words_of(&c.value);
            !w.is_empty() && !seen.has(&w)
        })
        .map(|c| (part.as_ref().is_some_and(|p| words_of(&c.value).iter().any(|w| w.starts_with(p.as_str()))), c))
        .collect();
    // A stable sort on the prefix match: the order each source gave stays inside each group.
    keep.sort_by_key(|(starts, c)| (!*starts, c.order));
    let mut seen_values: Vec<String> = Vec::new();
    keep.into_iter()
        .filter(|(_, c)| {
            let dup = seen_values.contains(&c.value);
            seen_values.push(c.value.clone());
            !dup
        })
        .take(max)
        .map(|(starts, c)| {
            // "hog" is completed, not followed by "in hogwarts"; "a button in" gets the bare name.
            let back = if starts { 2 } else { 1 };
            let bare = leads(back);
            let replace = if starts { toks.last().map_or(0, |t| typed[t.bytes.0..].encode_utf16().count()) } else { 0 };
            // A ready answer that opens with the very word just typed ("on" then "on Facebook") does not repeat it.
            let repeats = bare && words_of(&c.value).first().is_some_and(|w| toks.len().checked_sub(back).is_some_and(|i| toks[i].norm == *w));
            let insert = match c.value.split_once(' ') {
                Some((_, rest)) if repeats => rest.to_owned(),
                _ if bare => c.value.clone(),
                _ => c.insert,
            };
            Opt { label: c.value.clone(), insert, value: c.value, replace }
        })
        .collect()
}

/// What the options are asked for: the slot, how it is read, and the text typed so far.
#[derive(Clone, Copy)]
pub struct Query<'a> {
    pub id: &'a str,
    pub slot: Option<&'a Slot>,
    pub kind: Kind,
    pub cats: &'a Categories,
    pub category: Option<&'a super::read::Category>,
    pub typed: &'a str,
    pub seen: &'a Seen<'a>,
}

/// Up to three options for a slot, filtered by what is typed (what is already there is not offered) and ranked by it
/// (the word being typed first). The same text always gives the same options in the same order.
#[must_use]
pub fn build(q: &Query<'_>, src: &Sources) -> Vec<Opt> {
    build_n(q, src, MAX_OPTIONS)
}

/// [`build`] with another limit: the questions of the chat take up to the Wizard's four, the typing hint three.
#[must_use]
pub fn build_n(q: &Query<'_>, src: &Sources, max: usize) -> Vec<Opt> {
    let Query { id, slot, kind, cats, category, typed, seen } = *q;
    let ar = is_arabic(typed);
    let prep = |v: &str| if ar { format!("في {v}") } else { format!("in {v}") };
    let cands: Vec<Cand> = match kind {
        Kind::Text => Vec::new(),
        Kind::Choice => slot
            .map(|s| {
                s.choices
                    .iter()
                    .enumerate()
                    .map(|(order, c)| {
                        let value = if ar { c.ar.clone().unwrap_or_else(|| c.en.clone()) } else { c.en.clone() };
                        Cand { insert: value.clone(), value, order }
                    })
                    .collect()
            })
            .unwrap_or_default(),
        Kind::List => options_of(id, category, cats)
            .map(|(en, arl)| {
                let list = if ar && !arl.is_empty() { arl } else { en };
                list.iter().enumerate().map(|(order, v)| Cand { value: v.clone(), insert: v.clone(), order }).collect()
            })
            .unwrap_or_default(),
        Kind::School => src.schools.iter().enumerate().map(|(order, n)| Cand { value: n.clone(), insert: if ar { format!("لـ {n}") } else { format!("for {n}") }, order }).collect(),
        Kind::Page => src.routes.iter().enumerate().map(|(order, r)| Cand { value: r.clone(), insert: prep(r), order }).collect(),
        Kind::Place => {
            // The pack's own repositories first, then the rest by name; the pages of the repository in play come
            // before them when there is one (they are the more specific answer).
            let mut names: Vec<&String> = src.repos.iter().filter(|r| src.repo.as_ref() != Some(*r)).collect();
            names.sort_by(|a, b| src.pack_repos.contains(b).cmp(&src.pack_repos.contains(a)).then_with(|| cmp16(a, b)));
            let routes = src.routes.iter().map(|r| (r, true));
            let repos = names.into_iter().map(|n| (n, false));
            let all: Vec<(&String, bool)> = if src.repo.is_some() { routes.chain(repos).collect() } else { repos.collect() };
            all.into_iter().enumerate().map(|(order, (v, _))| Cand { value: v.clone(), insert: prep(v), order }).collect()
        }
    };
    rank(cands, typed, seen, max)
}
