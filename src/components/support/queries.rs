use std::{fs, path::{Path, PathBuf}};

use super::{
    config::{JOBS, MAX_DRAFT_BYTES, MAX_READING_BYTES},
    parse::{bad, parse_bench, parse_cases, parse_kb, parse_run, parse_scorecard},
    trial::to_mark,
    reader::{self, Gates},
    send,
    types::{Scorecard, SupportError, SupportState},
    validation::valid_id,
};

/// Everything the place shows, from `<claude>/state`, with reading switched off. Never fails.
#[must_use]
pub fn read_state(claude: &Path) -> SupportState {
    read_state_with(claude, &Gates::default(), reader::now_secs())
}

/// Like [`read_state`], with the setting and the computer's ability to read, at `now` (seconds since the epoch).
#[must_use]
pub fn read_state_with(claude: &Path, gates: &Gates, now: u64) -> SupportState {
    let read = |p: PathBuf| fs::read_to_string(p).ok();
    let dir = claude.join("state/support");
    let health = reader::read_health(claude);
    let cases = read(dir.join("cases.json")).map(|t| parse_cases(&t)).unwrap_or_default();
    SupportState {
        to_mark: to_mark(&cases.cases),
        cases,
        groups: reader::groups_of(&health, gates, now),
        sends: send::read_sends(claude),
        health,
        bench: read(dir.join("bench.json")).map(|t| parse_bench(&t)).unwrap_or_default(),
        kb: read(dir.join("kb-today.json")).map(|t| parse_kb(&t)).unwrap_or_default(),
        runs: JOBS
            .iter()
            .map(|j| parse_run(j, read(claude.join(format!("state/runs/support:{j}.json"))).as_deref()))
            .collect(),
    }
}

/// The scorecard on disk under `<claude>/state/support`; none yet is empty.
#[must_use]
pub fn read_scorecard(claude: &Path) -> Scorecard {
    fs::read_to_string(claude.join("state/support/scorecard.json")).map(|t| parse_scorecard(&t)).unwrap_or_default()
}

/// A draft the app may read or open: a file under `<home>/.cache/support` (symlinks and `..` resolved first).
///
/// # Errors
/// When the path is outside that folder, is not a file, or is too big.
pub fn draft_in(path: &str, home: &Path) -> Result<PathBuf, SupportError> {
    let root = home.join(".cache/support").canonicalize().map_err(|_| bad("there are no drafts on this computer"))?;
    let real = Path::new(path).canonicalize().map_err(|_| bad("the draft was not found"))?;
    if !real.starts_with(&root) {
        return Err(bad("a draft must be under ~/.cache/support"));
    }
    let meta = fs::metadata(&real).map_err(|_| bad("the draft was not found"))?;
    if !meta.is_file() {
        return Err(bad("the draft is not a file"));
    }
    if meta.len() > MAX_DRAFT_BYTES {
        return Err(bad("the draft is too big to show"));
    }
    Ok(real)
}

/// A per-case Markdown file: `<home>/.cache/support/<school>/<dir>/<caseId>.md`. The case id and its school come from
/// `cases.json` and must be plain names (no separators, no `..`), so nothing can point outside the cache.
///
/// # Errors
/// On an id or school that is not a plain name, a symlink out of the cache, or a file that is too big.
/// A case with no file (or an unknown case) is `Ok(None)`.
fn case_markdown_in(dir: &str, case_id: &str, claude: &Path, home: &Path) -> Result<Option<String>, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("not a valid case id"));
    }
    let Some(text) = fs::read_to_string(claude.join("state/support/cases.json")).ok() else { return Ok(None) };
    let Some(case) = parse_cases(&text).cases.into_iter().find(|c| c.id == case_id) else { return Ok(None) };
    if !valid_id(&case.school) {
        return Err(bad("not a valid school name"));
    }
    let file = home.join(".cache/support").join(&case.school).join(dir).join(format!("{case_id}.md"));
    let Ok(real) = file.canonicalize() else { return Ok(None) };
    let root = home.join(".cache/support").canonicalize().map_err(|_| bad("there is nothing under ~/.cache/support on this computer"))?;
    if !real.starts_with(&root) {
        return Err(bad("the file must be under ~/.cache/support"));
    }
    let meta = fs::metadata(&real).map_err(|_| bad("the file was not found"))?;
    if !meta.is_file() {
        return Ok(None);
    }
    if meta.len() > MAX_READING_BYTES {
        return Err(bad("the file is too big to show"));
    }
    fs::read_to_string(real).map(Some).map_err(|e| SupportError::Run(format!("could not read the file: {e}")))
}

/// The reading of a case: `<home>/.cache/support/<school>/readings/<caseId>.md`.
///
/// # Errors
/// See [`case_markdown_in`].
pub fn reading_in(case_id: &str, claude: &Path, home: &Path) -> Result<Option<String>, SupportError> {
    case_markdown_in("readings", case_id, claude, home)
}

/// The English formula the classifier wrote for a case: `<home>/.cache/support/<school>/prompts/<caseId>.md`.
///
/// # Errors
/// See [`case_markdown_in`].
pub fn formula_in(case_id: &str, claude: &Path, home: &Path) -> Result<Option<String>, SupportError> {
    case_markdown_in("prompts", case_id, claude, home)
}
