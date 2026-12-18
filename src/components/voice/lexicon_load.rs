//! Builds the lexicon from its three files and holds it: `words.json` (kun's names), `gate-vocab.json` (the taught
//! `dictionary`) and `words-removed.json`. A session takes [`current`] once and keeps it; the one-shot dictation command takes
//! it per call, and the answer is rebuilt only when one of the files changed.

use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, PoisonError},
    time::SystemTime,
};

use serde_json::Value;

use super::{
    lexicon::Lexicon,
    lexicon_cache::{self, FILE as WORDS},
    lexicon_pairs::{self, FILE as REMOVED},
    namefix,
};

/// `dictionary` of a `gate-vocab.json` text: string to string pairs, anything else skipped.
#[must_use]
pub fn dictionary_of(raw: &str) -> BTreeMap<String, String> {
    let Ok(v) = serde_json::from_str::<Value>(raw) else { return BTreeMap::new() };
    v.get("dictionary")
        .and_then(Value::as_object)
        .map(|o| o.iter().filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_owned()))).collect())
        .unwrap_or_default()
}

/// The lexicon of a machine folder (`<kun home>/machine`); `gate-vocab.json` sits beside it. Missing or damaged files give less.
#[must_use]
pub fn load_from(machine: &Path) -> Lexicon {
    let names = lexicon_cache::read(machine).map(|f| lexicon_cache::names_of(&f)).unwrap_or_default();
    let gate = machine.parent().unwrap_or(machine).join("gate-vocab.json");
    let dictionary = std::fs::read_to_string(gate).map(|s| dictionary_of(&s)).unwrap_or_default();
    Lexicon::build(names, &dictionary, &lexicon_pairs::read_removed(machine))
}

fn stamps(machine: &Path) -> Vec<Option<SystemTime>> {
    let gate = machine.parent().unwrap_or(machine).join("gate-vocab.json");
    [machine.join(WORDS), gate, machine.join(REMOVED)].iter().map(|p| std::fs::metadata(p).and_then(|m| m.modified()).ok()).collect()
}

type Held = Option<(PathBuf, Vec<Option<SystemTime>>, Arc<Lexicon>)>;
static HELD: Mutex<Held> = Mutex::new(None);

/// [`load_from`], rebuilt only when a file changed.
#[must_use]
pub fn cached(machine: &Path) -> Arc<Lexicon> {
    let now = stamps(machine);
    let mut held = HELD.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some((p, s, lex)) = held.as_ref()
        && p == machine
        && *s == now
    {
        return Arc::clone(lex);
    }
    let lex = Arc::new(load_from(machine));
    *held = Some((machine.to_path_buf(), now, Arc::clone(&lex)));
    lex
}

/// The machine's folder, when there is one.
#[must_use]
pub fn machine_dir() -> Option<PathBuf> {
    crate::pack::machine_dir().ok()
}

/// What a session, a transcript, a cleanup or a dictation starts with: the lexicon from the files, never waiting for the
/// network. A stale `words.json` is asked for again behind the call. The lexicon is also made the one `namefix::fix` uses.
#[must_use]
pub fn current() -> Arc<Lexicon> {
    let Some(machine) = machine_dir() else { return Arc::new(Lexicon::builtin()) };
    lexicon_cache::refresh_if_stale(&machine, lexicon_cache::now_secs());
    let lex = cached(&machine);
    namefix::install(Arc::clone(&lex));
    lex
}
