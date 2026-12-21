use std::{collections::HashMap, path::PathBuf, time::{Instant, SystemTime}};

use super::{
    config::{STALE, WORD_MAX},
    fold::Folded,
    options::{self, Opt, Sources},
    questions,
    read::{
        Category, Engine, FVocab, Gate, GateInput, Pack, SkillItem, TaskInput, TaskSpec, classify,
    },
    slots::{self, Formula, Kind, Outcome, Seen, Slot, evaluate, kind_of, lookup, picked},
    types::{IntentError, OptionsRequest, Reading, Request},
};
use crate::{root, gate::{self, moves, vocab}, pack, profile};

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
    pub(super) engine: Engine,
    pub(super) vocab: FVocab,
    /// Department, then formula id.
    pub(super) formulas: HashMap<String, HashMap<String, Formula>>,
    pub(super) departments: Vec<String>,
    vocab_path: Option<PathBuf>,
    vocab_mtime: Option<SystemTime>,
    /// The person's own corrections, folded with the vocabulary.
    moves_path: Option<PathBuf>,
    moves_mtime: Option<SystemTime>,
    built: Instant,
}

fn mtime(path: Option<&PathBuf>) -> Option<SystemTime> {
    std::fs::metadata(path?).and_then(|m| m.modified()).ok()
}

impl Index {
    /// An index from parts already in hand (tests, and the disk build).
    #[must_use]
    pub fn new(engine: Engine, vocab: FVocab, formulas: HashMap<String, HashMap<String, Formula>>, departments: Vec<String>) -> Self {
        Self { engine, vocab, formulas, departments, vocab_path: None, vocab_mtime: None, moves_path: None, moves_mtime: None, built: Instant::now() }
    }

    /// Reads the packs, the vocabulary, the categories and the catalog this computer may use, the way the gate's own
    /// commands do. A part that cannot be read is empty: the reader still works on the rest.
    #[must_use]
    pub fn from_disk() -> Self {
        let vocab_path = pack::machine_dir().ok().map(|m| vocab::path_beside(&m));
        let moves_path = pack::machine_dir().ok().map(|m| moves::path_in(&m));
        let resolved = profile::current().ok();
        let allowed: Vec<String> = resolved.as_ref().map(|r| r.profile.departments.iter().map(|d| d.name.clone()).collect()).unwrap_or_default();
        let (packs, formulas) = pack::kun_dir().map(|kun| load_packs(&kun, &allowed)).unwrap_or_default();
        let categories = pack::kun_dir().ok().and_then(|kun| gate::categories_in(&kun).ok()).unwrap_or_else(|| serde_json::json!({ "categories": [] }));
        let env = root::Env::from_process();
        let scope = resolved.as_ref().and_then(|r| root::allowed_ids(&env, &r.profile).ok().flatten());
        let items: Vec<SkillItem> = root::list_items_scoped(&env, scope.as_ref())
            .ok()
            .and_then(|i| serde_json::to_value(i).ok())
            .and_then(|v| serde_json::from_value(v).ok())
            .unwrap_or_default();
        let engine = Engine::new(&packs, &categories, &items);
        let engine = match pack::kun_dir() {
            Ok(kun) => engine.learn_from(&kun),
            Err(_) => engine,
        };
        let (vocab_mtime, moves_mtime) = (mtime(vocab_path.as_ref()), mtime(moves_path.as_ref()));
        let vocab_file = vocab_path.as_deref().map(vocab::cached).unwrap_or_default();
        let vocab_file = match &moves_path {
            Some(path) => moves::with_moves(vocab_file, path),
            None => vocab_file,
        };
        let vocab = engine.fold_vocab(&vocab_file);
        Self { engine, vocab, formulas, departments: allowed, vocab_path, vocab_mtime, moves_path, moves_mtime, built: Instant::now() }
    }

    /// Old, or the vocabulary file changed since it was folded.
    pub(super) fn stale(&self) -> bool {
        self.built.elapsed() > STALE || mtime(self.vocab_path.as_ref()) != self.vocab_mtime || mtime(self.moves_path.as_ref()) != self.moves_mtime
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
    pub(super) fn live_questions_sources(&self, req: &questions::QuestionsRequest, kind: Kind) -> Sources {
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
    pub(super) fn live_sources(&self, a: &Analysis<'_>, kind: Kind) -> Sources {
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
pub(super) fn load_packs(kun: &std::path::Path, allowed: &[String]) -> (Vec<Pack>, HashMap<String, HashMap<String, Formula>>) {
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
