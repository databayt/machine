//! gate — the main gate: every message goes through one silent pipeline before it reaches a lead agent.
//!
//! The pipeline itself is pure TypeScript (`pure.ts`). This side owns what must live on the Mac:
//! the vocabulary file (`~/.kun/gate-vocab.json`, cached by modification time), the department packs the
//! gate scores (the pack loader plus the `items` and `repos` the page needs), the append-only ledger
//! of prompts (`~/.kun/machine/prompts.jsonl`), the 1-3-gram pool behind ghost text, and a background
//! loop that uploads the ledger to kun, redacted. Nothing unredacted leaves the computer.

use std::{
    path::PathBuf,
    sync::{
        LazyLock, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use serde::Serialize;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[path = "ledger.rs"]
pub mod ledger;
#[path = "pool.rs"]
pub mod pool;
#[path = "redact.rs"]
pub mod redact;
#[path = "sync.rs"]
pub mod sync;
#[path = "vocab.rs"]
pub mod vocab;

use crate::{
    network::api::{ApiError, HttpApi},
    pack::{self, PackInfo, station},
    profile,
};
use ledger::{Entry, Line};
use pool::{Index, PoolEntry};
use vocab::Vocab;

/// How often the ledger is uploaded while the app runs.
const INTERVAL: Duration = Duration::from_mins(1);
/// After a record or a finish, wait this long (more may follow) before uploading.
const DEBOUNCE: Duration = Duration::from_secs(5);
const POOL_LIMIT: usize = 200;
const POOL_MAX: usize = 500;

#[derive(Debug, thiserror::Error)]
pub enum GateError {
    #[error("{0}")]
    Invalid(&'static str),
    #[error("{0}")]
    Io(String),
    #[error(transparent)]
    Api(#[from] ApiError),
    #[error("{0}")]
    Pack(String),
}

impl Serialize for GateError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// A record or a finish asks for an upload; the loop answers after [`DEBOUNCE`].
static KICK: LazyLock<tokio::sync::Notify> = LazyLock::new(tokio::sync::Notify::new);
/// One upload at a time: the timer and a kick never overlap.
static RUNNING: LazyLock<tokio::sync::Mutex<()>> = LazyLock::new(|| tokio::sync::Mutex::new(()));
/// The pool index, built lazily and rebuilt after the ledger changed.
static INDEX: Mutex<Option<Index>> = Mutex::new(None);
static DIRTY: AtomicBool = AtomicBool::new(true);

/// Runs blocking disk work (ledger, vocabulary, the index build) off the async workers.
async fn off_thread<T: Send + 'static>(f: impl FnOnce() -> Result<T, GateError> + Send + 'static) -> Result<T, GateError> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| GateError::Io(e.to_string()))?
}

fn machine() -> Result<PathBuf, GateError> {
    pack::machine_dir().map_err(|e| GateError::Io(e.to_string()))
}

fn login() -> String {
    crate::settings::load().map(|s| s.login).unwrap_or_default()
}

fn with_index<T>(f: impl FnOnce(&Index) -> T) -> Result<T, GateError> {
    let machine = machine()?;
    let mut slot = INDEX.lock().unwrap_or_else(PoisonError::into_inner);
    if slot.is_none() || DIRTY.swap(false, Ordering::SeqCst) {
        let ledger = ledger::load(&ledger::path_in(&machine));
        *slot = Some(Index::build(&ledger, &vocab::cached(&vocab::path_beside(&machine))));
    }
    Ok(f(slot.as_ref().unwrap_or(&Index::default())))
}

async fn upload_now() -> Result<sync::Report, GateError> {
    let _one_at_a_time = RUNNING.lock().await;
    let login = login();
    // The hub recomputes the hash with the token's login: with no login nothing could ever match.
    if login.is_empty() {
        return Ok(sync::Report::default());
    }
    let api = HttpApi::from_process()?;
    let cutoff = station::iso_utc_ms(station::now_ms().saturating_sub(sync::PENDING_GRACE_SECS * 1000));
    sync::run(&api, &ledger::path_in(&machine()?), &login, &cutoff).await
}

async fn background() {
    tokio::time::sleep(Duration::from_secs(12)).await;
    loop {
        match upload_now().await {
            Ok(r) if r.sent > 0 => tracing::debug!("gate: sent {}, accepted {}, rejected {}", r.sent, r.accepted, r.rejected),
            Ok(_) => {}
            Err(GateError::Api(ApiError::NoToken)) => tracing::debug!("no machine token yet; prompts not uploaded"),
            Err(e) => tracing::warn!("gate upload failed: {e}"),
        }
        tokio::select! {
            () = tokio::time::sleep(INTERVAL) => {}
            () = KICK.notified() => tokio::time::sleep(DEBOUNCE).await,
        }
    }
}

/// A department's pack as the gate scores it: what the app already loads, plus `items` and `repos`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GatePack {
    #[serde(flatten)]
    pub info: PackInfo,
    /// `skill:build`, `agent:tech`, ...
    pub items: Vec<String>,
    pub repos: Vec<String>,
    /// The department's formulas: their trigger phrases score, the best match is carried to the prompt.
    pub formulas: Vec<GateFormula>,
    /// The sub-departments with the words and formulas the gate picks them by (`subs` in the pack.json).
    pub sub_rules: Vec<GateSub>,
}

/// One sub-department as the gate scores it: its words, and the formula ids that belong to it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct GateSub {
    pub name: String,
    pub keywords: Triggers,
    pub formulas: Vec<String>,
}

/// The valid subs of a pack's raw JSON; a sub with a bad name is skipped, every other field is optional.
fn subs_of(raw: &serde_json::Value) -> Vec<GateSub> {
    raw.get("subs")
        .and_then(serde_json::Value::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|s| {
                    let name = s.get("name")?.as_str()?.trim().to_owned();
                    if !pack::valid_name(&name) {
                        return None;
                    }
                    Some(GateSub {
                        keywords: Triggers { en: strings_of(&s["keywords"], "en"), ar: strings_of(&s["keywords"], "ar") },
                        formulas: s.get("formulas").and_then(serde_json::Value::as_array).map(|f| f.iter().filter_map(|x| x.as_str().map(str::to_owned)).collect()).unwrap_or_default(),
                        name,
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// The trigger phrases of one formula, English and Arabic.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Triggers {
    pub en: Vec<String>,
    pub ar: Vec<String>,
}

/// One formula as the gate reads it: the header's id, route and triggers, and the body after the header.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct GateFormula {
    pub id: String,
    pub route: Option<String>,
    pub triggers: Triggers,
    /// `## Task` ... with `{{slot}}` placeholders; the page fills the headings.
    pub body: String,
}

/// A department's formulas from `departments/<dept>/formulas/*.md`, ordered by id. Reads each file's header
/// with the pack's own parser ([`pack::formula_header`]); files that do not parse are skipped.
#[must_use]
pub fn formulas_of(kun: &std::path::Path, dept: &str) -> Vec<GateFormula> {
    if !pack::valid_name(dept) {
        return Vec::new();
    }
    let Ok(rd) = std::fs::read_dir(kun.join("departments").join(dept).join("formulas")) else {
        return Vec::new();
    };
    let mut out: Vec<GateFormula> = rd
        .filter_map(Result::ok)
        .filter(|e| e.path().extension().is_some_and(|x| x == "md"))
        .filter_map(|e| std::fs::read_to_string(e.path()).ok())
        .filter_map(|raw| {
            let header = pack::formula_header(&raw)?;
            let id = header.get("id")?.as_str()?.trim().to_owned();
            if !pack::valid_name(&id) {
                return None;
            }
            let rest = raw.strip_prefix("---")?;
            let body = rest.find("\n---").map(|at| rest[at + 4..].trim().to_owned()).unwrap_or_default();
            Some(GateFormula {
                route: header.get("route").and_then(serde_json::Value::as_str).map(str::to_owned).filter(|r| !r.is_empty()),
                triggers: Triggers { en: strings_of(&header["triggers"], "en"), ar: strings_of(&header["triggers"], "ar") },
                body,
                id,
            })
        })
        .collect();
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}

fn strings_of(v: &serde_json::Value, key: &str) -> Vec<String> {
    v.get(key)
        .and_then(serde_json::Value::as_array)
        .map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_owned)).collect())
        .unwrap_or_default()
}

/// One pack through the loader, with `items` and `repos` read from the same `pack.json` and the department's formulas.
///
/// # Errors
/// When the department name is bad.
pub fn pack_in(kun: &std::path::Path, dept: &str) -> Result<GatePack, GateError> {
    let info = pack::info_in(kun, dept).map_err(|e| GateError::Pack(e.to_string()))?;
    let raw = std::fs::read_to_string(kun.join("departments").join(dept).join("pack.json"))
        .ok()
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .unwrap_or_default();
    Ok(GatePack { info, items: strings_of(&raw, "items"), repos: strings_of(&raw, "repos"), formulas: formulas_of(kun, dept), sub_rules: subs_of(&raw) })
}

/// `vocab` — the learned vocabulary (empty defaults when the file is missing).
#[tauri::command]
async fn vocab() -> Result<Vocab, GateError> {
    off_thread(|| Ok(vocab::cached(&vocab::path_beside(&machine()?)))).await
}

/// `packs` — the packs of the departments this machine may use, for scoring.
#[tauri::command]
async fn packs() -> Result<Vec<GatePack>, GateError> {
    off_thread(|| {
        let kun = pack::kun_dir().map_err(|e| GateError::Pack(e.to_string()))?;
        let allowed: Vec<String> = profile::current()
            .map(|r| r.profile.departments.into_iter().map(|d| d.name).collect())
            .unwrap_or_default();
        Ok(pack::departments_in(&kun)
            .into_iter()
            .filter(|d| allowed.contains(d))
            .filter_map(|d| pack_in(&kun, &d).ok())
            .collect())
    })
    .await
}

/// The most `categories.json` may weigh: a bigger file is refused.
const CATEGORIES_MAX: u64 = 256 * 1024;

/// The shared category file of `kun`, parsed. A missing file is an empty list, never an error.
///
/// # Errors
/// When the file is too big, unreadable, not JSON, or not an object with a `categories` array.
pub fn categories_in(kun: &std::path::Path) -> Result<serde_json::Value, GateError> {
    let path = kun.join("departments").join("_shared").join("categories.json");
    let meta = match std::fs::metadata(&path) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            return Ok(serde_json::json!({ "version": 1, "fallback": null, "categories": [] }));
        }
        Err(e) => return Err(GateError::Pack(format!("categories.json: {e}"))),
    };
    if meta.len() > CATEGORIES_MAX {
        return Err(GateError::Pack("categories.json is over 256 KiB".into()));
    }
    let text = std::fs::read_to_string(&path).map_err(|e| GateError::Pack(format!("categories.json: {e}")))?;
    let value: serde_json::Value =
        serde_json::from_str(&text).map_err(|e| GateError::Pack(format!("categories.json is not JSON: {e}")))?;
    if !value.get("categories").is_some_and(serde_json::Value::is_array) {
        return Err(GateError::Pack("categories.json needs a categories array".into()));
    }
    Ok(value)
}

/// `categories` — the shared category file the gate matches a prompt against.
#[tauri::command]
async fn categories() -> Result<serde_json::Value, GateError> {
    off_thread(|| {
        let kun = pack::kun_dir().map_err(|e| GateError::Pack(e.to_string()))?;
        categories_in(&kun)
    })
    .await
}

/// `record` — appends one prompt to the ledger. The time and the hash are stamped here.
#[tauri::command]
async fn record(line: Line) -> Result<Line, GateError> {
    let done = off_thread(move || {
        let done = ledger::complete(line, &login(), station::iso_utc_ms(station::now_ms()))?;
        ledger::append(&ledger::path_in(&machine()?), &Entry::Line(done.clone()))?;
        Ok(done)
    })
    .await?;
    DIRTY.store(true, Ordering::SeqCst);
    KICK.notify_one();
    Ok(done)
}

/// `finish` — how a prompt's run ended. The reader folds it into the prompt by id.
#[tauri::command]
async fn finish(
    id: String,
    outcome: String,
    ms: u64,
    session_id: Option<String>,
    trace: Option<serde_json::Value>,
) -> Result<(), GateError> {
    if !ledger::valid_outcome(&outcome) {
        return Err(GateError::Invalid("the outcome is pending, ok, fail or fallback"));
    }
    off_thread(move || ledger::append(&ledger::path_in(&machine()?), &Entry::Finish { id, outcome, ms, session_id, trace: ledger::bounded_trace(trace) })).await?;
    DIRTY.store(true, Ordering::SeqCst);
    KICK.notify_one();
    Ok(())
}

/// `record_reject` — the person undid an autocorrect (`from` was changed to `to`, they put it back).
/// Local only: it is never uploaded, only read by the learn step.
#[tauri::command]
async fn record_reject(from: String, to: String, source: String) -> Result<(), GateError> {
    off_thread(move || {
        let entry = ledger::reject_entry(station::now_ms(), &from, &to, &source)?;
        ledger::append(&ledger::path_in(&machine()?), &entry)
    })
    .await
}

/// `record_edit` — a dictated word was changed before the send. Local only.
#[tauri::command]
async fn record_edit(heard: String, sent: String, dept: String) -> Result<(), GateError> {
    off_thread(move || {
        let entry = ledger::edit_entry(station::now_ms(), &heard, &sent, &dept)?;
        ledger::append(&ledger::path_in(&machine()?), &entry)
    })
    .await
}

/// `pool` — entries that could complete `prefix`, the department's own first. The page ranks them.
#[tauri::command]
async fn pool(prefix: String, dept: String, limit: Option<usize>) -> Result<Vec<PoolEntry>, GateError> {
    let limit = limit.unwrap_or(POOL_LIMIT).clamp(1, POOL_MAX);
    off_thread(move || with_index(|i| i.candidates(&prefix, &dept, limit))).await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("gate")
        .invoke_handler(tauri::generate_handler![vocab, packs, categories, record, finish, record_reject, record_edit, pool])
        .setup(|_app, _api| {
            tauri::async_runtime::spawn(background());
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
