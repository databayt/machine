use std::{collections::BTreeMap, path::Path, time::Duration};

use super::{
    config::{BOARD_TIMEOUT, FILL_TIMEOUT, MATCH_TIMEOUT, SCRIPT, SCRIPTS_DIR},
    health,
    paths::kun_dir,
    station_args::{board_args, fill_args, match_args, questions_args},
    station_parse::{parse_board, parse_board_all, parse_fill, parse_match, parse_questions},
    station_types::{Board, Filled, Match, Questions, StationFocus},
    types::PackError,
};

/// The login saved in settings; empty when none.
pub(super) fn saved_login() -> String {
    crate::settings::load().map(|s| s.login).unwrap_or_default()
}

/// Runs the station script with `args`. The script must resolve under `<kun>/.claude/scripts`.
pub(super) async fn run_station(args: Vec<String>, timeout: Duration) -> Result<String, String> {
    let kun = kun_dir().map_err(|e| e.to_string())?;
    let home = dirs::home_dir().ok_or("could not find the home folder")?;
    run_station_in(&kun, &home, args, timeout).await
}

pub(super) async fn run_station_in(kun: &Path, home: &Path, args: Vec<String>, timeout: Duration) -> Result<String, String> {
    let mut cmd = vec!["node".to_owned(), kun.join(SCRIPT).display().to_string()];
    cmd.extend(args);
    let checked = health::safe_argv_under(&cmd, home, &[kun.join(SCRIPTS_DIR)])?;
    health::run(&checked, timeout, home).await
}

/// `args` of a board call with `--all` (every scored candidate) put before `--json` when `all`.
#[must_use]
pub fn with_all(mut args: Vec<String>, all: bool) -> Vec<String> {
    if all {
        let at = args.iter().rposition(|a| a == "--json").unwrap_or(args.len());
        args.insert(at, "--all".to_owned());
    }
    args
}

/// The board for a department. Never fails: a failure is an empty board that says why. With `all`
/// the script is asked for every candidate and its weights too.
pub async fn board(
    dept: &str,
    repo: Option<&str>,
    health_level: Option<&str>,
    focus: &StationFocus,
    all: bool,
) -> Board {
    let login = saved_login();
    let empty = |why: String| Board {
        department: dept.to_owned(),
        repo: repo.filter(|r| !r.is_empty()).map(str::to_owned),
        options: Vec::new(),
        error: Some(why),
        sprint: None,
        weights: None,
        candidates: None,
    };
    let args = match board_args(dept, repo, &login, health_level, focus) {
        Ok(a) => with_all(a, all),
        Err(e) => return empty(e.to_string()),
    };
    match run_station(args, BOARD_TIMEOUT).await {
        Ok(out) if all => parse_board_all(&out, dept, repo),
        Ok(out) => parse_board(&out, dept, repo),
        Err(e) => empty(e),
    }
}

/// One formula filled with `set`.
///
/// # Errors
/// A message when the arguments are bad, the script is not available or its answer is not a prompt.
pub async fn fill(
    dept: &str,
    id: &str,
    repo: Option<&str>,
    set: &BTreeMap<String, String>,
    focus: &StationFocus,
) -> Result<Filled, PackError> {
    let args = fill_args(dept, id, repo, &saved_login(), set, focus)?;
    let out = run_station(args, FILL_TIMEOUT).await.map_err(PackError::Station)?;
    parse_fill(&out)
}

/// The open questions of a formula, read by the script (no model).
///
/// # Errors
/// A message when the arguments are bad, the script is not available or its answer is not a list.
pub async fn questions(
    dept: &str,
    id: &str,
    repo: Option<&str>,
    set: &BTreeMap<String, String>,
) -> Result<Questions, PackError> {
    let args = questions_args(dept, id, repo, set)?;
    let out = run_station(args, FILL_TIMEOUT).await.map_err(PackError::Station)?;
    parse_questions(&out)
}

/// A question that would start a formula which does something: it is answered instead. A formula that only reads may take one.
fn starts_work(dept: &str, id: &str, text: &str) -> bool {
    crate::intent::question::is_question(text)
        && crate::pack::kun_dir().is_ok_and(|kun| crate::gate::formulas_of(&kun, dept).iter().any(|f| f.id == id && f.acts()))
}

/// Typed text to a formula. Never fails: a failure is "no match".
pub async fn match_text(dept: &str, text: &str, repo: Option<&str>, focus: &StationFocus) -> Match {
    // A message the person moved is matched in the department they put it in, and nowhere else.
    let asked = text.to_owned();
    let home = tauri::async_runtime::spawn_blocking(move || crate::gate::moves::home_of(&asked)).await.ok().flatten().filter(|h| h != dept);
    let (from, no_focus) = (dept, StationFocus::default());
    let (dept, focus) = home.as_deref().map_or((from, focus), |h| (h, &no_focus));
    let Ok(Some(args)) = match_args(dept, text, repo, focus) else {
        return Match::default();
    };
    match run_station(args, MATCH_TIMEOUT).await {
        Ok(out) => {
            let mut m = parse_match(&out);
            if let Some(h) = &home {
                if m.dept.as_ref().is_some_and(|d| d != h) {
                    return Match::default();
                }
                m.dept = Some(h.clone());
            }
            if let Some(id) = &m.id {
                // What the station itself took from the sentence stands.
                for (slot, value) in crate::intent::details::in_text(m.dept.as_deref().unwrap_or(dept), id, text).await {
                    m.set.entry(slot).or_insert(value);
                }
            }
            if m.id.as_deref().is_some_and(|id| starts_work(m.dept.as_deref().unwrap_or(dept), id, text)) { Match { read: m.read, ..Match::default() } } else { m }
        }
        Err(e) => {
            tracing::warn!("station match: {e}");
            Match::default()
        }
    }
}
