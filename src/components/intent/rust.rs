//! intent — reads what a person is typing and offers the next missing detail with real options, offline and
//! without a model. Two commands: `read` (the page's gate and task, plus what to ask next) and `options`.
//!
//! The message reader is a port of the page's (`read.rs`, equal to it case by case in `parity.fixture.json`); the slots
//! of the matched formula (or the category's requirements) say what is still missing (`slots.rs`); the options come
//! from this computer's repositories, a repository's pages, the formula's choices and the sales pipeline (`options.rs`).
//!
//! The packs, vocabulary, categories and catalog are folded once into an [`Index`] and kept for a couple of minutes;
//! it is rebuilt when it is old and when the vocabulary file changes. Nothing here logs a text, an option or a name.

use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        Arc, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant, SystemTime},
};

use serde::{Deserialize, Serialize};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[path = "fold.rs"]
pub mod fold;
#[path = "options.rs"]
pub mod options;
#[path = "questions.rs"]
pub mod questions;
#[path = "read.rs"]
pub mod read;
#[path = "slots.rs"]
pub mod slots;

use crate::{
    catalog,
    gate::{self, vocab},
    pack, profile,
};
use fold::Folded;
use options::{Opt, Sources};
use read::{Category, Engine, FVocab, Gate, GateInput, Pack, SkillItem, TaskInput, TaskSpec, classify};
use slots::{Formula, Kind, Outcome, Pick, Seen, Slot, evaluate, kind_of, lookup, picked};

/// How long the folded index is kept before it is built again.
const STALE: Duration = Duration::from_mins(2);
/// The longest text, in bytes, one call reads.
const TEXT_MAX: usize = 100_000;
const LIST_MAX: usize = 2000;
const WORD_MAX: usize = 500;

#[derive(Debug, thiserror::Error)]
pub enum IntentError {
    #[error("{0}")]
    Invalid(&'static str),
    #[error("{0}")]
    Io(String),
}

impl Serialize for IntentError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

/// What the page sends, the same for both commands (camelCase).
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Request {
    pub text: String,
    /// `typed` or `voice`; anything else is typed.
    pub source: String,
    pub selected_dept: String,
    pub repo: Option<String>,
    pub hidden: Vec<String>,
    /// `from→to` dictionary fixes the person undid.
    pub rejected: Vec<String>,
    pub attachments: Vec<String>,
    pub picks: Vec<Pick>,
    /// Slots the person passed over (Esc, or wrote on): not asked again, and not counted as filled.
    pub skipped: Vec<String>,
    pub refined: Option<String>,
    /// `front` when the front layer rewrote the text; anything else is the refine.
    pub rewritten_by: Option<String>,
    pub id: String,
}

impl Request {
    /// The inputs are re-checked here: the page's own checks are a convenience, not a gate.
    fn check(&self) -> Result<(), IntentError> {
        let long = |v: &[String]| v.len() > LIST_MAX || v.iter().any(|s| s.len() > WORD_MAX);
        if self.text.len() > TEXT_MAX || self.refined.as_ref().is_some_and(|r| r.len() > TEXT_MAX) {
            return Err(IntentError::Invalid("the text is too long"));
        }
        if self.selected_dept.len() > WORD_MAX || self.id.len() > WORD_MAX || self.repo.as_ref().is_some_and(|r| r.len() > WORD_MAX) {
            return Err(IntentError::Invalid("a field is too long"));
        }
        if long(&self.hidden) || long(&self.rejected) || long(&self.attachments) || long(&self.skipped) {
            return Err(IntentError::Invalid("a list is too long"));
        }
        if self.picks.len() > 64 || self.picks.iter().any(|p| p.slot.len() > WORD_MAX || p.value.len() > WORD_MAX) {
            return Err(IntentError::Invalid("too many picks, or a pick is too long"));
        }
        Ok(())
    }
}

/// `options` asks the same as `read`, for one slot.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct OptionsRequest {
    #[serde(flatten)]
    pub request: Request,
    pub slot: String,
}

/// The answer of `read`: the gate and the task as the page's, and what to ask next.
#[derive(Debug, Clone, Serialize)]
pub struct Reading {
    pub gate: Gate,
    pub task: TaskSpec,
    #[serde(flatten)]
    pub outcome: Outcome,
}

/// One request analysed: the gate, the task, and the state of the slots.
pub struct Analysis<'i> {
    pub gate: Gate,
    pub task: TaskSpec,
    pub outcome: Outcome,
    formula: Option<&'i Formula>,
    category: Option<&'i Category>,
    raw: Folded,
    corrected: Folded,
}

/// Everything folded once: the engine, the vocabulary and the slots of every formula.
pub struct Index {
    engine: Engine,
    vocab: FVocab,
    /// Department, then formula id.
    formulas: HashMap<String, HashMap<String, Formula>>,
    departments: Vec<String>,
    vocab_path: Option<PathBuf>,
    vocab_mtime: Option<SystemTime>,
    built: Instant,
}

fn mtime(path: Option<&PathBuf>) -> Option<SystemTime> {
    std::fs::metadata(path?).and_then(|m| m.modified()).ok()
}

impl Index {
    /// An index from parts already in hand (tests, and the disk build).
    #[must_use]
    pub fn new(engine: Engine, vocab: FVocab, formulas: HashMap<String, HashMap<String, Formula>>, departments: Vec<String>) -> Self {
        Self { engine, vocab, formulas, departments, vocab_path: None, vocab_mtime: None, built: Instant::now() }
    }

    /// Reads the packs, the vocabulary, the categories and the catalog this computer may use, the way the gate's own
    /// commands do. A part that cannot be read is empty: the reader still works on the rest.
    #[must_use]
    pub fn from_disk() -> Self {
        let vocab_path = pack::machine_dir().ok().map(|m| vocab::path_beside(&m));
        let resolved = profile::current().ok();
        let allowed: Vec<String> = resolved.as_ref().map(|r| r.profile.departments.iter().map(|d| d.name.clone()).collect()).unwrap_or_default();
        let (packs, formulas) = pack::kun_dir().map(|kun| load_packs(&kun, &allowed)).unwrap_or_default();
        let categories = pack::kun_dir().ok().and_then(|kun| gate::categories_in(&kun).ok()).unwrap_or_else(|| serde_json::json!({ "categories": [] }));
        let env = catalog::Env::from_process();
        let scope = resolved.as_ref().and_then(|r| catalog::allowed_ids(&env, &r.profile).ok().flatten());
        let items: Vec<SkillItem> = catalog::list_items_scoped(&env, scope.as_ref())
            .ok()
            .and_then(|i| serde_json::to_value(i).ok())
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or_default();
        let engine = Engine::new(&packs, &categories, &items);
        let vocab_file = vocab_path.as_deref().map(vocab::cached).unwrap_or_default();
        let vocab = engine.fold_vocab(&vocab_file);
        let vocab_mtime = mtime(vocab_path.as_ref());
        Self { engine, vocab, formulas, departments: allowed, vocab_path, vocab_mtime, built: Instant::now() }
    }

    /// Old, or the vocabulary file changed since it was folded.
    fn stale(&self) -> bool {
        self.built.elapsed() > STALE || mtime(self.vocab_path.as_ref()) != self.vocab_mtime
    }

    /// The gate, the task and the slots for one request.
    ///
    /// # Errors
    /// When an input is over its limit.
    pub fn analyze(&self, req: &Request) -> Result<Analysis<'_>, IntentError> {
        req.check()?;
        let undone = (!req.rejected.is_empty()).then(|| self.vocab.without_rejected(&req.rejected));
        let source = if req.source == "voice" { "voice" } else { "typed" };
        let gate = self.engine.run_gate(
            undone.as_ref().unwrap_or(&self.vocab),
            &GateInput { raw: &req.text, source, selected_dept: &req.selected_dept, repo: req.repo.as_deref(), hidden: &req.hidden },
        );
        let mut task = self.engine.build_task(
            &gate,
            &TaskInput { id: &req.id, refined: req.refined.as_deref(), selected_dept: &req.selected_dept, attachments: &req.attachments, rewritten_by: req.rewritten_by.as_deref() },
        );
        let raw = Folded::new(&req.text);
        let corrected = Folded::new(&gate.corrected);
        let cats = self.engine.categories();
        let category = classify(&corrected, cats);
        let formula = gate.formula.as_deref().and_then(|id| self.formulas.get(&gate.used_dept)?.get(id));
        let seen = Seen { raw: &raw, corrected: &corrected };
        let outcome = evaluate(formula, cats, category, &task.missing, &seen, &req.picks, &req.skipped);
        // A pick that still stands fills its slot, so the task no longer lists it as missing.
        task.missing.retain(|m| !picked(&m.id, &req.picks, &seen));
        Ok(Analysis { gate, task, outcome, formula, category, raw, corrected })
    }

    /// `read`: the gate and the task as the page's, and what to ask next.
    ///
    /// # Errors
    /// When an input is over its limit.
    pub fn read(&self, req: &Request) -> Result<Reading, IntentError> {
        let a = self.analyze(req)?;
        Ok(Reading { gate: a.gate, task: a.task, outcome: a.outcome })
    }

    /// `questions` with the sources of this computer: the repository in play is the request's.
    fn live_questions_sources(&self, req: &questions::QuestionsRequest, kind: Kind) -> Sources {
        let mut src = Sources { repo: req.repo.clone(), ..Sources::default() };
        let formula_repo = self.formulas.get(&req.department).and_then(|f| f.get(&req.formula)).and_then(|f| f.repo.clone());
        let in_play = || req.repo.clone().or(formula_repo.clone());
        match kind {
            Kind::Place => {
                src.repos = options::repo_names();
                src.pack_repos = self.engine.pack(&req.department).map(|p| p.repos().into_iter().map(str::to_owned).collect()).unwrap_or_default();
                src.routes = req.repo.as_deref().map(options::routes_of).unwrap_or_default();
            }
            Kind::Page => {
                src.repo = in_play();
                src.routes = src.repo.as_deref().map(options::routes_of).unwrap_or_default();
            }
            Kind::School if self.departments.iter().any(|d| d == "sales") => src.schools = options::schools(),
            Kind::School | Kind::Choice | Kind::List | Kind::Text => {}
        }
        src
    }

    fn slot_and_kind(&self, a: &Analysis<'_>, id: &str) -> (Option<Slot>, Kind) {
        let slot = lookup(id, a.formula.map(|f| f.slots.as_slice()), a.category);
        let kind = kind_of(id, slot.as_ref(), self.engine.categories());
        (slot, kind)
    }

    /// `options` with the sources `sources` gives: up to three, filtered and ranked by what is typed.
    ///
    /// # Errors
    /// When an input is over its limit.
    pub fn options_with(&self, req: &OptionsRequest, sources: impl FnOnce(&Analysis<'_>, Kind) -> Sources) -> Result<Vec<Opt>, IntentError> {
        if req.slot.len() > WORD_MAX {
            return Err(IntentError::Invalid("a field is too long"));
        }
        let a = self.analyze(&req.request)?;
        let (slot, kind) = self.slot_and_kind(&a, &req.slot);
        let src = sources(&a, kind);
        let seen = Seen { raw: &a.raw, corrected: &a.corrected };
        Ok(options::build(
            &options::Query { id: &req.slot, slot: slot.as_ref(), kind, cats: self.engine.categories(), category: a.category, typed: &req.request.text, seen: &seen },
            &src,
        ))
    }

    /// The sources of this computer: only the ones the slot's kind needs, each from its cache, so a keystroke
    /// never waits for a disk walk or the CRM.
    fn live_sources(&self, a: &Analysis<'_>, kind: Kind) -> Sources {
        let mut src = Sources { repo: a.gate.repo.clone(), ..Sources::default() };
        let in_play = || a.gate.repo.clone().or_else(|| a.formula.and_then(|f| f.repo.clone()));
        match kind {
            Kind::Place => {
                src.repos = options::repo_names();
                src.pack_repos = self.engine.pack(&a.gate.used_dept).map(|p| p.repos().into_iter().map(str::to_owned).collect()).unwrap_or_default();
                src.routes = a.gate.repo.as_deref().map(options::routes_of).unwrap_or_default();
            }
            Kind::Page => {
                src.repo = in_play();
                src.routes = src.repo.as_deref().map(options::routes_of).unwrap_or_default();
            }
            Kind::School if self.departments.iter().any(|d| d == "sales") => src.schools = options::schools(),
            Kind::School | Kind::Choice | Kind::List | Kind::Text => {}
        }
        src
    }
}

/// The packs of the allowed departments as the reader takes them (the gate's own `GatePack`, through its JSON, which
/// is the page's shape), and the slots of each department's formulas. A department that does not load is left out.
fn load_packs(kun: &std::path::Path, allowed: &[String]) -> (Vec<Pack>, HashMap<String, HashMap<String, Formula>>) {
    let mut packs = Vec::new();
    let mut formulas = HashMap::new();
    for dept in pack::departments_in(kun).into_iter().filter(|d| allowed.contains(d)) {
        let Ok(p) = gate::pack_in(kun, &dept) else { continue };
        let Ok(p) = serde_json::to_value(&p).and_then(serde_json::from_value::<Pack>) else { continue };
        formulas.insert(dept.clone(), slots::formula_slots_in(kun, &dept));
        packs.push(p);
    }
    (packs, formulas)
}

static INDEX: Mutex<Option<Arc<Index>>> = Mutex::new(None);
static REBUILDING: AtomicBool = AtomicBool::new(false);

/// The shared index. The first caller waits for it; later an old one is served while a new one is built behind it, so
/// typing never pauses for a rebuild. Blocking: call off the async workers.
fn current() -> Arc<Index> {
    let mut slot = INDEX.lock().unwrap_or_else(PoisonError::into_inner);
    let Some(have) = slot.as_ref().map(Arc::clone) else {
        let first = Arc::new(Index::from_disk());
        *slot = Some(Arc::clone(&first));
        return first;
    };
    drop(slot);
    if have.stale() && !REBUILDING.swap(true, Ordering::SeqCst) {
        let started = std::thread::Builder::new().name("intent-index".to_owned()).spawn(|| {
            let fresh = Arc::new(Index::from_disk());
            *INDEX.lock().unwrap_or_else(PoisonError::into_inner) = Some(fresh);
            REBUILDING.store(false, Ordering::SeqCst);
        });
        if started.is_err() {
            REBUILDING.store(false, Ordering::SeqCst);
        }
    }
    have
}

/// Runs blocking work (the index build, the fold) off the async workers.
async fn off_thread<T: Send + 'static>(f: impl FnOnce() -> Result<T, IntentError> + Send + 'static) -> Result<T, IntentError> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| IntentError::Io(e.to_string()))?
}

/// `read` — the gate and the task for the text, the next missing detail, what is filled, and whether it is ready.
#[tauri::command]
async fn read(request: Request) -> Result<Reading, IntentError> {
    off_thread(move || current().read(&request)).await
}

/// `options` — up to three real options for one slot, each with the text to append.
#[tauri::command]
async fn options(request: OptionsRequest) -> Result<Vec<Opt>, IntentError> {
    off_thread(move || {
        let index = current();
        index.options_with(&request, |a, k| index.live_sources(a, k))
    })
    .await
}

/// How long `questions` waits for a list that is still being read: about a second in all.
const COLD_TRIES: u32 = 8;
const COLD_WAIT: Duration = Duration::from_millis(125);

/// `questions` — what a request composed from taps still needs, as questions with real choices (no model).
#[tauri::command]
async fn questions(request: questions::QuestionsRequest) -> Result<questions::Questions, IntentError> {
    off_thread(move || {
        let index = current();
        let ask = || index.questions_with(&request, |k| index.live_questions_sources(&request, k));
        let mut out = ask()?;
        // A tap is not a keystroke: it may wait a moment for a cold list (the pages need the clones first, then the walk).
        for _ in 0..COLD_TRIES {
            if !out.cold() {
                break;
            }
            std::thread::sleep(COLD_WAIT);
            out = ask()?;
        }
        Ok(out)
    })
    .await
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("intent").invoke_handler(tauri::generate_handler![read, options, questions])
        .setup(|_app, _api| {
            // Folded before the first message is typed, so the first pause does not wait for the disk.
            tauri::async_runtime::spawn_blocking(|| {
                let _ = current();
                let _ = options::repo_names();
            });
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
