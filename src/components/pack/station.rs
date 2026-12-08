//! The station: the departure board, the switch and the conductor of kun's `station.mjs`.
//!
//! Three commands run `node <kun>/.claude/scripts/station.mjs …` with no shell and return typed
//! answers: `board` (at most three home options), `fill` (one formula turned into a prompt) and
//! `match_text` (typed text to a formula id). The script is pure and fast (about 0.1 s); every
//! failure here degrades to an empty answer, never a crash and never a blocked home. The log
//! (`station-log.jsonl`) is what the script reads back to score the board.

use std::{
    collections::BTreeMap,
    fs,
    io::Write as _,
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use ts_rs::TS;

use super::{PackError, health, kun_dir, machine_dir, valid_name};

/// The script, relative to kun's checkout.
pub const SCRIPT: &str = ".claude/scripts/station.mjs";
/// The only folder a station script may live in.
const SCRIPTS_DIR: &str = ".claude/scripts";
pub const BOARD_TIMEOUT: Duration = Duration::from_secs(5);
pub const MATCH_TIMEOUT: Duration = Duration::from_secs(5);
pub const FILL_TIMEOUT: Duration = Duration::from_secs(10);
/// The home shows at most this many options.
pub const MAX_OPTIONS: usize = 3;
/// The longest typed text sent to the switch, in characters.
const MAX_TEXT_CHARS: usize = 500;
/// The longest slot value sent to `fill`, in characters.
const MAX_SLOT_CHARS: usize = 300;

/// A map of facets whose values may arrive as strings, numbers or booleans.
fn lenient_map<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<String, String>, D::Error> {
    let raw = Option::<BTreeMap<String, Value>>::deserialize(d)?.unwrap_or_default();
    Ok(raw
        .into_iter()
        .filter_map(|(k, v)| {
            let v = match v {
                Value::String(s) => s,
                Value::Number(n) => n.to_string(),
                Value::Bool(b) => b.to_string(),
                _ => return None,
            };
            Some((k, v))
        })
        .collect())
}

/// One of the options on the home, already ordered by the script.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct BoardOption {
    /// `waiting`, `next` or `start`.
    pub role: String,
    /// The formula id, e.g. `video.film.plan`.
    pub id: String,
    pub label_en: String,
    pub label_ar: String,
    /// A lucide icon name; the UI falls back to a bulb.
    pub icon: Option<String>,
    /// The route id the formula runs in.
    pub route: Option<String>,
    /// `issue` or `none`: whether accepting the plan records an issue.
    pub record: String,
    pub score: f64,
    pub why: Vec<String>,
    /// `formula` (the tap fills the formula) or `quick` (the tap writes `prompt` and refines it); an older kun sends none, which is a formula.
    #[serde(deserialize_with = "known_kind")]
    pub kind: String,
    /// A quick action's ready prompt; none for a formula.
    pub prompt: Option<String>,
    /// The slot values to hand back to `fill`.
    #[serde(deserialize_with = "lenient_map")]
    pub set: BTreeMap<String, String>,
    /// `private` or `own` when the formula says where its data lives; anything else is none.
    #[serde(deserialize_with = "known_data")]
    pub data: Option<String>,
}

/// What the person is focused on: the sub-department, the block and the open issue. It re-ranks the board and
/// is handed to `match` and `fill`; every field is optional and an empty or invalid one is left out of the call,
/// so an older kun (which knows none of the flags) still works.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default, rename_all = "camelCase")]
pub struct StationFocus {
    pub sub: Option<String>,
    pub block: Option<String>,
    /// `databayt/<repo>#<n>`.
    pub issue: Option<String>,
    pub issue_title: Option<String>,
    /// The issue's labels, comma separated.
    pub issue_labels: Option<String>,
}

/// The sprint's goal and tasks as the station prints them on the board.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
pub struct BoardSprint {
    pub number: u32,
    pub title: String,
    /// First and last day, `YYYY-MM-DD`.
    pub start: String,
    pub end: String,
    pub goal: Words,
    pub tasks: Vec<SprintTask>,
}

/// One task of the sprint file, with the issue it became once it has one.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
pub struct SprintTask {
    pub id: String,
    pub title: String,
    pub formula: Option<String>,
    /// `databayt/<repo>#<n>`, once the task has an issue.
    pub issue: Option<String>,
    pub owner: Option<String>,
    pub points: Option<u32>,
    pub due: Option<String>,
    pub state: Option<String>,
    /// Whether the title must stay out of a prompt. A kun that sends no flag (older) reads as private.
    #[serde(default = "private_by_default")]
    pub private: bool,
}

/// The fail-safe: no flag means private.
const fn private_by_default() -> bool {
    true
}

/// The departure board: zero to three options. `error` says why it is empty when it failed.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
pub struct Board {
    pub department: String,
    pub repo: Option<String>,
    pub options: Vec<BoardOption>,
    pub error: Option<String>,
    /// The department's current sprint; none when the station sends none (an older kun) or it is malformed.
    pub sprint: Option<BoardSprint>,
    /// `--all` only: the scoring weights the script sent. Not in the TS `Board`; `BoardAll` adds it.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(skip)]
    pub weights: Option<Value>,
    /// `--all` only: every candidate the script ranked (the client scores them). Not in the TS `Board`.
    #[serde(skip_serializing_if = "Option::is_none")]
    #[ts(skip)]
    pub candidates: Option<Value>,
}

/// A local reference the formula wants on the CDN: where it is, where it goes and its link.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct FillUpload {
    pub local: String,
    pub key: String,
    pub url: String,
}

/// One formula, filled. Unfilled slots stay in `prompt` as the script writes them.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Filled {
    pub id: String,
    pub prompt: String,
    pub route: Option<String>,
    pub record: String,
    pub missing: Vec<String>,
    /// The formula the request asked for when the script moved it to another.
    pub redirected_from: Option<String>,
    pub uploads: Vec<FillUpload>,
    /// The model the formula asks for (`opus`, `sonnet` or `haiku`; never anything else, never Fable).
    pub model: Option<String>,
    /// The effort the formula asks for (`low` .. `max`).
    pub effort: Option<String>,
    /// `private` or `own` when the formula says where its data lives; anything else is none.
    #[serde(deserialize_with = "known_data")]
    pub data: Option<String>,
}

/// A string in both languages.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Words {
    pub en: String,
    pub ar: String,
}

/// One choice of a question.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct QuestionOption {
    #[serde(deserialize_with = "lenient_string")]
    pub value: String,
    pub label: Words,
    /// Slots this choice sets on the others (a combined "cut"); the UI ignores it, `fill` applies it.
    #[serde(deserialize_with = "lenient_opt_map", skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub sets: Option<BTreeMap<String, String>>,
}

/// One slot the formula still wants answered: asked with no model, answered from a list or typed.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Question {
    pub slot: String,
    /// `choice`, `ask` or `market`.
    pub kind: String,
    pub q: Words,
    pub options: Vec<QuestionOption>,
    #[serde(deserialize_with = "lenient_opt_string")]
    pub default: Option<String>,
    #[serde(deserialize_with = "lenient_opt_string")]
    pub current: Option<String>,
}

/// The questions of one formula, in the formula's order; empty when nothing is left to ask.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Questions {
    pub id: String,
    pub questions: Vec<Question>,
    /// The line said before the questions, placeholders already filled; none when the formula has no intro.
    pub intro: Option<Words>,
}

fn scalar(v: Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s),
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    }
}

fn lenient_string<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(Option::<Value>::deserialize(d)?.and_then(scalar).unwrap_or_default())
}

fn lenient_opt_map<'de, D: Deserializer<'de>>(d: D) -> Result<Option<BTreeMap<String, String>>, D::Error> {
    let raw = Option::<Value>::deserialize(d)?;
    Ok(match raw {
        Some(Value::Object(_)) => Some(lenient_map(raw.unwrap_or(Value::Null)).map_err(serde::de::Error::custom)?),
        _ => None,
    })
}

fn lenient_opt_string<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    Ok(Option::<Value>::deserialize(d)?.and_then(scalar))
}

/// A formula's data class: only `private` and `own` are kept, so nothing else reaches the UI.
fn known_data<'de, D: Deserializer<'de>>(d: D) -> Result<Option<String>, D::Error> {
    Ok(Option::<Value>::deserialize(d)?
        .and_then(scalar)
        .filter(|s| matches!(s.as_str(), "private" | "own")))
}

/// A whole number from the script: an integer, or a float with no fraction. Anything else is none.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
fn whole_u32(v: &Value) -> Option<u32> {
    match v.as_u64() {
        Some(n) => u32::try_from(n).ok(),
        None => v
            .as_f64()
            .filter(|f| f.is_finite() && f.fract() == 0.0 && (0.0..=f64::from(u32::MAX)).contains(f))
            .map(|f| f as u32),
    }
}

/// A formula option's kind: `quick` or (anything else, including none) `formula`.
fn known_kind<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    Ok(match Option::<Value>::deserialize(d)?.and_then(scalar).as_deref() {
        Some("quick") => "quick".to_owned(),
        _ => "formula".to_owned(),
    })
}

/// The switch's answer for typed text.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(default)]
pub struct Match {
    /// The formula id, or none.
    pub id: Option<String>,
    pub confidence: f64,
    /// Another department when the text names one.
    pub dept: Option<String>,
    /// Slot values the sentence itself gave ("give the classroom scene to sedon" names the piece
    /// and the person); handed to `fill` with the id.
    #[serde(deserialize_with = "lenient_map")]
    pub set: BTreeMap<String, String>,
}

/// A formula id: `video.film.plan`.
#[must_use]
pub fn valid_formula_id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && !s.starts_with(['.', '-'])
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '-' | '_'))
        && !s.contains("..")
}

fn valid_slot_key(s: &str) -> bool {
    !s.is_empty() && s.len() <= 32 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn valid_slot_value(s: &str) -> bool {
    s.chars().count() <= MAX_SLOT_CHARS && !s.chars().any(char::is_control)
}

fn valid_repo(s: &str) -> bool {
    valid_name(s)
}

/// The leading arguments every call shares.
fn common(dept: &str, repo: Option<&str>, login: &str) -> Result<Vec<String>, PackError> {
    if !valid_name(dept) {
        return Err(PackError::BadName);
    }
    let mut a = vec!["--dept".to_owned(), dept.to_owned()];
    if let Some(r) = repo.filter(|r| !r.is_empty()) {
        if !valid_repo(r) {
            return Err(PackError::BadRepo(r.to_owned()));
        }
        a.extend(["--repo".to_owned(), r.to_owned()]);
    }
    if !login.is_empty() && crate::profile::valid_login(login) {
        a.extend(["--login".to_owned(), login.to_owned()]);
    }
    Ok(a)
}

/// The longest issue title or label list handed to the station, in characters.
const MAX_FOCUS_CHARS: usize = 200;

/// A free-text focus value as one argument: controls dropped, spaces collapsed, no leading dash (so it can
/// never read as a flag), at most [`MAX_FOCUS_CHARS`]; `None` when nothing is left.
fn focus_text(s: &str) -> Option<String> {
    let t: String = s
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let t: String = t.trim_start_matches('-').trim_start().chars().take(MAX_FOCUS_CHARS).collect();
    let t = t.trim().to_owned();
    (!t.is_empty()).then_some(t)
}

/// `databayt/<repo>#<n>` and nothing else.
#[must_use]
pub fn valid_issue_ref(s: &str) -> bool {
    s.strip_prefix("databayt/")
        .and_then(|rest| rest.split_once('#'))
        .is_some_and(|(repo, n)| valid_repo(repo) && !n.is_empty() && n.len() <= 9 && n.chars().all(|c| c.is_ascii_digit()))
}

/// Which parts of the focus a verb takes.
#[derive(Clone, Copy)]
enum FocusFor {
    /// `board`: sub, block, issue, issue title and labels.
    Board,
    /// `match`: sub and block.
    Match,
    /// `fill`: sub, block and issue.
    Fill,
}

/// The focus flags for one verb. Empty and invalid values are left out; so is everything for a default focus,
/// which makes the call byte-identical to what an older kun gets today.
fn focus_args(f: &StationFocus, verb: FocusFor) -> Vec<String> {
    let mut a = Vec::new();
    let named = |v: &Option<String>| v.as_deref().filter(|s| valid_name(s)).map(str::to_owned);
    if let Some(s) = named(&f.sub) {
        a.extend(["--sub".to_owned(), s]);
    }
    if let Some(b) = named(&f.block) {
        a.extend(["--block".to_owned(), b]);
    }
    if matches!(verb, FocusFor::Match) {
        return a;
    }
    let Some(issue) = f.issue.as_deref().filter(|i| valid_issue_ref(i)) else {
        return a;
    };
    a.extend(["--issue".to_owned(), issue.to_owned()]);
    if matches!(verb, FocusFor::Board) {
        if let Some(t) = f.issue_title.as_deref().and_then(focus_text) {
            a.extend(["--issue-title".to_owned(), t]);
        }
        if let Some(l) = f.issue_labels.as_deref().and_then(focus_text) {
            a.extend(["--issue-labels".to_owned(), l]);
        }
    }
    a
}

/// The arguments of `board`, after the script path.
///
/// # Errors
/// On a bad department or repo name.
pub fn board_args(
    dept: &str,
    repo: Option<&str>,
    login: &str,
    health: Option<&str>,
    focus: &StationFocus,
) -> Result<Vec<String>, PackError> {
    let mut a = vec!["board".to_owned()];
    a.extend(common(dept, repo, login)?);
    a.extend(focus_args(focus, FocusFor::Board));
    if let Some(h) = health.filter(|h| matches!(*h, "green" | "orange" | "red")) {
        a.extend(["--health".to_owned(), h.to_owned()]);
    }
    a.push("--json".to_owned());
    Ok(a)
}

/// The arguments of `fill`, after the script path.
///
/// # Errors
/// On a bad formula id, department, repo or slot.
pub fn fill_args(
    dept: &str,
    id: &str,
    repo: Option<&str>,
    login: &str,
    set: &BTreeMap<String, String>,
    focus: &StationFocus,
) -> Result<Vec<String>, PackError> {
    if !valid_formula_id(id) {
        return Err(PackError::Station("formula id is invalid".to_owned()));
    }
    let mut a = vec!["fill".to_owned(), id.to_owned()];
    a.extend(common(dept, repo, login)?);
    a.extend(focus_args(focus, FocusFor::Fill));
    a.extend(set_args(set)?);
    a.push("--json".to_owned());
    Ok(a)
}

fn set_args(set: &BTreeMap<String, String>) -> Result<Vec<String>, PackError> {
    let mut a = Vec::new();
    for (k, v) in set {
        if !valid_slot_key(k) || !valid_slot_value(v) {
            return Err(PackError::Station(format!("slot `{k}` is invalid")));
        }
        a.extend(["--set".to_owned(), format!("{k}={v}")]);
    }
    Ok(a)
}

/// The arguments of `questions`, after the script path.
///
/// # Errors
/// On a bad formula id, department, repo or slot.
pub fn questions_args(
    dept: &str,
    id: &str,
    repo: Option<&str>,
    set: &BTreeMap<String, String>,
) -> Result<Vec<String>, PackError> {
    if !valid_formula_id(id) {
        return Err(PackError::Station("formula id is invalid".to_owned()));
    }
    let mut a = vec!["questions".to_owned(), id.to_owned()];
    a.extend(common(dept, repo, "")?);
    a.extend(set_args(set)?);
    a.push("--json".to_owned());
    Ok(a)
}

/// The 14 stages of a film, in order.
pub const STAGE_KEYS: [&str; 14] = [
    "request", "research", "brief", "script", "storyboard", "assets", "visual", "audio", "edit", "render", "qa",
    "approval", "cdn", "publish",
];

/// A film id: `hogwarts-intro-introduction-v001`.
#[must_use]
pub fn valid_film_id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 96
        && !s.starts_with(['.', '-'])
        && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        && !s.contains("..")
}

fn project_args(project: Option<&str>) -> Result<Vec<String>, PackError> {
    match project.filter(|p| !p.is_empty()) {
        None => Ok(Vec::new()),
        Some(p) if valid_film_id(p) => Ok(vec!["--project".to_owned(), p.to_owned()]),
        Some(_) => Err(PackError::Station("film id is invalid".to_owned())),
    }
}

/// The arguments of `settings`, after the script path. `--all` asks for every tab with its `when` and the `jobs`
/// list, so a switch of sub or block is answered here with no new process; a kun that does not know the flag
/// prints the tabs of one sub (or an error), and [`settings`] asks again without it.
///
/// # Errors
/// On a bad department, repo or film id.
pub fn settings_args(dept: &str, repo: Option<&str>, project: Option<&str>) -> Result<Vec<String>, PackError> {
    let mut a = vec!["settings".to_owned()];
    a.extend(common(dept, repo, "")?);
    a.extend(project_args(project)?);
    a.push("--all".to_owned());
    a.push("--json".to_owned());
    Ok(a)
}

/// `settings` as an older kun reads it: no `--all`.
fn settings_args_plain(dept: &str, repo: Option<&str>, project: Option<&str>) -> Result<Vec<String>, PackError> {
    let mut a = settings_args(dept, repo, project)?;
    a.retain(|x| x != "--all");
    Ok(a)
}

/// The arguments of `compose`, after the script path. The `set` keys are choice keys (`ratio`), and
/// their values may hold spaces, `:` and `+` (`9:16`, `burned in`): the slot rule already allows them.
///
/// # Errors
/// On a bad department, repo, film id or `set` entry.
pub fn compose_args(
    dept: &str,
    repo: Option<&str>,
    project: Option<&str>,
    set: &BTreeMap<String, String>,
) -> Result<Vec<String>, PackError> {
    let mut a = vec!["compose".to_owned()];
    a.extend(common(dept, repo, "")?);
    a.extend(project_args(project)?);
    a.extend(set_args(set)?);
    a.push("--json".to_owned());
    Ok(a)
}

/// The arguments of `stage`, after the script path.
///
/// # Errors
/// On a bad department, film id or an unknown stage.
pub fn stage_args(dept: &str, project: &str, stage: &str) -> Result<Vec<String>, PackError> {
    if !STAGE_KEYS.contains(&stage) {
        return Err(PackError::Station(format!("unknown stage `{stage}`")));
    }
    if !valid_film_id(project) {
        return Err(PackError::Station("film id is invalid".to_owned()));
    }
    let mut a = vec!["stage".to_owned(), stage.to_owned()];
    a.extend(common(dept, None, "")?);
    a.extend(["--project".to_owned(), project.to_owned(), "--json".to_owned()]);
    Ok(a)
}

/// The arguments of `plan`, after the script path.
///
/// # Errors
/// On a bad formula id, department or repo name.
pub fn plan_args(dept: &str, id: &str, repo: Option<&str>) -> Result<Vec<String>, PackError> {
    if !valid_formula_id(id) {
        return Err(PackError::Station("formula id is invalid".to_owned()));
    }
    let mut a = vec!["plan".to_owned(), id.to_owned()];
    a.extend(common(dept, repo, "")?);
    a.push("--json".to_owned());
    Ok(a)
}

/// The text the switch reads: trimmed, at most [`MAX_TEXT_CHARS`], and without leading dashes so it
/// can never read as a flag. `None` when nothing is left.
#[must_use]
pub fn clean_text(text: &str) -> Option<String> {
    let t: String = text
        .trim()
        .trim_start_matches('-')
        .trim_start()
        .chars()
        .filter(|c| !c.is_control() || *c == ' ')
        .take(MAX_TEXT_CHARS)
        .collect();
    let t = t.trim().to_owned();
    (!t.is_empty()).then_some(t)
}

/// The arguments of `match`, after the script path.
///
/// # Errors
/// On a bad department or repo name; `Ok(None)` when the text is empty.
pub fn match_args(
    dept: &str,
    text: &str,
    repo: Option<&str>,
    focus: &StationFocus,
) -> Result<Option<Vec<String>>, PackError> {
    let Some(text) = clean_text(text) else {
        return Ok(None);
    };
    let mut a = vec!["match".to_owned(), text];
    a.extend(common(dept, repo, "")?);
    a.extend(focus_args(focus, FocusFor::Match));
    a.push("--json".to_owned());
    Ok(Some(a))
}

/// The JSON object in a script's stdout; it may follow log noise, so a later `{` is tried too.
fn json_of(stdout: &str) -> Option<Value> {
    serde_json::from_str::<Value>(stdout.trim()).ok().or_else(|| {
        let start = stdout.find("{\n").or_else(|| stdout.find('{'))?;
        serde_json::from_str::<Value>(stdout[start..].trim()).ok()
    })
}

/// The board in the script's stdout. Options are read one by one (a bad one is skipped), the first
/// [`MAX_OPTIONS`] with an id are kept. Anything that is not a board is an empty one with its reason.
#[must_use]
pub fn parse_board(stdout: &str, dept: &str, repo: Option<&str>) -> Board {
    let empty = |error: Option<String>| Board {
        department: dept.to_owned(),
        repo: repo.filter(|r| !r.is_empty()).map(str::to_owned),
        options: Vec::new(),
        error,
        sprint: None,
        weights: None,
        candidates: None,
    };
    let Some(v) = json_of(stdout) else {
        return empty(Some("the station printed something that is not a board".to_owned()));
    };
    let options: Vec<BoardOption> = v
        .get("options")
        .and_then(Value::as_array)
        .map_or_else(Vec::new, |a| {
            a.iter()
                .filter_map(|o| serde_json::from_value::<BoardOption>(o.clone()).ok())
                .filter(|o| valid_formula_id(&o.id))
                .filter_map(|mut o| {
                    // A quick action is its prompt: one without a prompt cannot be tapped. A formula carries none.
                    o.prompt = o.prompt.map(|p| p.trim().to_owned()).filter(|p| !p.is_empty());
                    if o.kind == "quick" {
                        o.prompt.is_some().then_some(o)
                    } else {
                        "formula".clone_into(&mut o.kind);
                        o.prompt = None;
                        Some(o)
                    }
                })
                .take(MAX_OPTIONS)
                .collect()
        });
    let error = v.get("error").and_then(Value::as_str).map(str::to_owned);
    Board { options, error, sprint: parse_sprint(v.get("sprint")), ..empty(None) }
}

/// [`parse_board`] for a `--all` answer: the board plus the script's `weights` (an object) and
/// `candidates` (an array). An answer without a candidates array carries neither.
#[must_use]
pub fn parse_board_all(stdout: &str, dept: &str, repo: Option<&str>) -> Board {
    let board = parse_board(stdout, dept, repo);
    let Some(v) = json_of(stdout) else { return board };
    let candidates = v.get("candidates").filter(|c| c.is_array()).cloned();
    if candidates.is_none() {
        return board;
    }
    let weights = v.get("weights").filter(|w| w.is_object()).cloned();
    Board { weights, candidates, ..board }
}

/// One task of the sprint; one without an id or a title is skipped.
fn parse_sprint_task(v: &Value) -> Option<SprintTask> {
    let o = v.as_object()?;
    let text = |k: &str| o.get(k).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty());
    let own = |k: &str| text(k).map(str::to_owned);
    Some(SprintTask {
        id: own("id")?,
        title: own("title")?,
        formula: own("formula").filter(|f| valid_formula_id(f)),
        issue: own("issue"),
        owner: own("owner"),
        points: o.get("points").and_then(whole_u32),
        due: own("due"),
        state: own("state"),
        private: o.get("private").and_then(Value::as_bool).unwrap_or_else(private_by_default),
    })
}

/// The board's sprint, read leniently: anything that is not a sprint (no number, no title) is none.
fn parse_sprint(v: Option<&Value>) -> Option<BoardSprint> {
    let o = v?.as_object()?;
    let text = |k: &str| o.get(k).and_then(Value::as_str).map(str::trim).unwrap_or_default().to_owned();
    let title = text("title");
    if title.is_empty() {
        return None;
    }
    Some(BoardSprint {
        number: o.get("number").and_then(whole_u32)?,
        title,
        start: text("start"),
        end: text("end"),
        goal: o.get("goal").and_then(|g| serde_json::from_value::<Words>(g.clone()).ok()).unwrap_or_default(),
        tasks: o
            .get("tasks")
            .and_then(Value::as_array)
            .map_or_else(Vec::new, |a| a.iter().filter_map(parse_sprint_task).collect()),
    })
}

/// A filled formula from the script's stdout.
///
/// # Errors
/// When the output is not a fill, or the script reported an error.
pub fn parse_fill(stdout: &str) -> Result<Filled, PackError> {
    let v = json_of(stdout).ok_or_else(|| PackError::Station("the station printed something that is not a prompt".to_owned()))?;
    if let Some(e) = v.get("error").and_then(Value::as_str) {
        return Err(PackError::Station(e.to_owned()));
    }
    let mut f: Filled = serde_json::from_value(v)
        .map_err(|e| PackError::Station(format!("the station's prompt was not understood: {e}")))?;
    if f.id.is_empty() {
        return Err(PackError::Station("the station returned no formula".to_owned()));
    }
    // A formula may ask for a model; only the three Claude families pass, so Fable can never ride in.
    f.model = f.model.filter(|m| matches!(m.as_str(), "opus" | "sonnet" | "haiku"));
    f.effort = f.effort.filter(|e| matches!(e.as_str(), "low" | "medium" | "high" | "xhigh" | "max"));
    Ok(f)
}

/// The questions in the script's stdout. Questions without a slot, or with a bad slot name, are dropped.
///
/// # Errors
/// When the output is not a list of questions, or the script reported an error.
pub fn parse_questions(stdout: &str) -> Result<Questions, PackError> {
    let v = json_of(stdout).ok_or_else(|| PackError::Station("the station printed something that is not a list of questions".to_owned()))?;
    if let Some(e) = v.get("error").and_then(Value::as_str) {
        return Err(PackError::Station(e.to_owned()));
    }
    let id = v.get("id").and_then(Value::as_str).unwrap_or_default().to_owned();
    let questions = v
        .get("questions")
        .and_then(Value::as_array)
        .map_or_else(Vec::new, |a| {
            a.iter()
                .filter_map(|q| serde_json::from_value::<Question>(q.clone()).ok())
                .filter(|q| valid_slot_key(&q.slot))
                .collect()
        });
    let intro = v
        .get("intro")
        .and_then(|i| serde_json::from_value::<Words>(i.clone()).ok())
        .filter(|w| !w.en.is_empty() || !w.ar.is_empty());
    Ok(Questions { id, questions, intro })
}

/// The switch's answer; anything else is "no match".
#[must_use]
pub fn parse_match(stdout: &str) -> Match {
    let Some(v) = json_of(stdout) else {
        return Match::default();
    };
    let mut m: Match = serde_json::from_value(v).unwrap_or_default();
    m.id = m.id.filter(|i| valid_formula_id(i));
    m.dept = m.dept.filter(|d| valid_name(d));
    if !m.confidence.is_finite() {
        m.confidence = 0.0;
    }
    m
}

/// The login saved in settings; empty when none.
fn saved_login() -> String {
    crate::settings::load().map(|s| s.login).unwrap_or_default()
}

/// Runs the station script with `args`. The script must resolve under `<kun>/.claude/scripts`.
async fn run_station(args: Vec<String>, timeout: Duration) -> Result<String, String> {
    let kun = kun_dir().map_err(|e| e.to_string())?;
    let home = dirs::home_dir().ok_or("could not find the home folder")?;
    run_station_in(&kun, &home, args, timeout).await
}

async fn run_station_in(kun: &Path, home: &Path, args: Vec<String>, timeout: Duration) -> Result<String, String> {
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

/// A script answer that must be a JSON object; `{"error": "…"}` becomes an `Err`.
fn object_of(out: &str) -> Result<Value, PackError> {
    let v = json_of(out)
        .filter(Value::is_object)
        .ok_or_else(|| PackError::Station("the station printed something that is not JSON".to_owned()))?;
    match v.get("error") {
        Some(e) => Err(PackError::Station(e.as_str().map_or_else(|| e.to_string(), str::to_owned))),
        None => Ok(v),
    }
}

/// The department's Video settings menu as the script reads it, passed through.
///
/// # Errors
/// A message when the arguments are bad, the script is old or missing, or it answered an error.
pub async fn settings(dept: &str, repo: Option<&str>, project: Option<&str>) -> Result<Value, PackError> {
    let args = settings_args(dept, repo, project)?;
    let first = run_station(args, BOARD_TIMEOUT).await.map_err(PackError::Station).and_then(|out| object_of(&out));
    match first {
        // "no settings" is the department's answer, not the flag's: asking again would say it twice.
        Err(PackError::Station(m)) if m.contains("no settings") => Err(PackError::Station(m)),
        // A kun that rejects `--all` answers an error: ask once more the old way.
        Err(_) => {
            let plain = settings_args_plain(dept, repo, project)?;
            object_of(&run_station(plain, BOARD_TIMEOUT).await.map_err(PackError::Station)?)
        }
        ok => ok,
    }
}

/// A request composed from choices (no model), passed through.
///
/// # Errors
/// As [`settings`].
pub async fn compose(
    dept: &str,
    repo: Option<&str>,
    project: Option<&str>,
    set: &BTreeMap<String, String>,
) -> Result<Value, PackError> {
    let args = compose_args(dept, repo, project, set)?;
    object_of(&run_station(args, FILL_TIMEOUT).await.map_err(PackError::Station)?)
}

/// One production stage of a film, passed through.
///
/// # Errors
/// As [`settings`].
pub async fn stage(dept: &str, project: &str, stage: &str) -> Result<Value, PackError> {
    let args = stage_args(dept, project, stage)?;
    object_of(&run_station(args, BOARD_TIMEOUT).await.map_err(PackError::Station)?)
}

/// The plan of one formula, passed through. An older kun has no `plan` verb and answers an error.
///
/// # Errors
/// As [`settings`].
pub async fn plan(dept: &str, id: &str, repo: Option<&str>) -> Result<Value, PackError> {
    let args = plan_args(dept, id, repo)?;
    object_of(&run_station(args, FILL_TIMEOUT).await.map_err(PackError::Station)?)
}

/// Typed text to a formula. Never fails: a failure is "no match".
pub async fn match_text(dept: &str, text: &str, repo: Option<&str>, focus: &StationFocus) -> Match {
    let Ok(Some(args)) = match_args(dept, text, repo, focus) else {
        return Match::default();
    };
    match run_station(args, MATCH_TIMEOUT).await {
        Ok(out) => parse_match(&out),
        Err(e) => {
            tracing::warn!("station match: {e}");
            Match::default()
        }
    }
}

/// What the person did with an option.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "pack/types.ts")]
#[serde(rename_all = "lowercase")]
pub enum LogEvent {
    Pick,
    Dismiss,
}

/// One line of the log: `{ts, login, dept, repo, id, event}`.
#[derive(Serialize)]
struct LogLine<'a> {
    ts: &'a str,
    login: &'a str,
    dept: &'a str,
    repo: Option<&'a str>,
    id: &'a str,
    event: LogEvent,
}

/// The log line for one event, without the newline.
#[must_use]
pub fn log_line(ts: &str, login: &str, dept: &str, repo: Option<&str>, id: &str, event: LogEvent) -> String {
    let repo = repo.filter(|r| !r.is_empty());
    serde_json::to_string(&LogLine { ts, login, dept, repo, id, event }).unwrap_or_default()
}

/// A UTC time as `2026-11-22T09:30:00Z`, from seconds since the epoch.
#[must_use]
pub fn iso_utc(secs: u64) -> String {
    let (days, rem) = (secs / 86_400, secs % 86_400);
    // Civil date from days since 1970-01-01 (Howard Hinnant's algorithm).
    let z = i64::try_from(days).unwrap_or(0) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let day_of_year = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * day_of_year + 2) / 153;
    let d = day_of_year - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z",
        rem / 3600,
        rem % 3600 / 60,
        rem % 60
    )
}

/// The clock of one run, in milliseconds since the epoch, for the `run` line of the log. Every point is optional:
/// a run typed by hand has no `t_tap`, a run that never started has no `t_spawn`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct RunClock {
    /// The person tapped a formula (or the station filled one).
    pub tap: Option<u64>,
    /// The person pressed Send.
    pub send: Option<u64>,
    /// `ask` began in Rust (the IPC arrived).
    pub ask: Option<u64>,
    /// The folder, profile and route were ready.
    pub setup: Option<u64>,
    /// The CLI was about to be spawned.
    pub spawn: Option<u64>,
    /// The first event came back from the CLI.
    pub first_event: Option<u64>,
    /// The run ended.
    pub done: Option<u64>,
}

/// A time as `2026-11-22T09:30:00.123Z`, from milliseconds since the epoch.
#[must_use]
pub fn iso_utc_ms(ms: u64) -> String {
    let base = iso_utc(ms / 1000);
    format!("{}.{:03}Z", base.trim_end_matches('Z'), ms % 1000)
}

/// One `run` line: the five points the strip's timing needs, plus the two inside Rust (`t_ask`, `t_setup`).
#[must_use]
pub fn run_line(login: &str, dept: &str, repo: Option<&str>, id: Option<&str>, ok: bool, c: &RunClock) -> String {
    let iso = |t: Option<u64>| t.map(iso_utc_ms);
    let repo = repo.filter(|r| !r.is_empty());
    serde_json::to_string(&serde_json::json!({
        "ts": iso(c.done).unwrap_or_else(|| iso_utc(now_secs())),
        "login": login,
        "dept": dept,
        "repo": repo,
        "id": id,
        "event": "run",
        "ok": ok,
        "t_tap": iso(c.tap),
        "t_send": iso(c.send),
        "t_ask": iso(c.ask),
        "t_setup": iso(c.setup),
        "t_spawn": iso(c.spawn),
        "t_first_event": iso(c.first_event),
        "t_done": iso(c.done),
    }))
    .unwrap_or_default()
}

/// Appends a `run` line to the same log as the taps. Best effort: a run never fails because its timing could not be written.
pub fn log_run(dept: &str, repo: Option<&str>, id: Option<&str>, ok: bool, clock: &RunClock) {
    let Ok(machine) = machine_dir() else { return };
    let id = id.filter(|i| valid_formula_id(i));
    let login = saved_login();
    let login = if crate::profile::valid_login(&login) { login.as_str() } else { "" };
    if let Err(e) = append_line(&log_path(&machine), &run_line(login, dept, repo, id, ok, clock)) {
        tracing::debug!("run timing not logged: {e}");
    }
}

/// Milliseconds since the epoch.
#[must_use]
pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(0))
}

/// `<machine>/station-log.jsonl`, the file the script reads.
#[must_use]
pub fn log_path(machine: &Path) -> PathBuf {
    machine.join("station-log.jsonl")
}

/// Appends one line (and a newline) in a single write.
fn append_line(path: &Path, line: &str) -> Result<(), PackError> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| PackError::Io(dir.display().to_string(), e))?;
    }
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .map_err(|e| PackError::Io(path.display().to_string(), e))?;
    file.write_all(format!("{line}\n").as_bytes())
        .map_err(|e| PackError::Io(path.display().to_string(), e))
}

/// Records a tap or a dismissal in the machine folder's log.
///
/// # Errors
/// On a bad department, repo or id, or a filesystem failure.
pub fn log_event(dept: &str, repo: Option<&str>, id: &str, event: LogEvent) -> Result<(), PackError> {
    log_event_in(&machine_dir()?, &saved_login(), dept, repo, id, event, now_secs())
}

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

pub(super) fn log_event_in(
    machine: &Path,
    login: &str,
    dept: &str,
    repo: Option<&str>,
    id: &str,
    event: LogEvent,
    now: u64,
) -> Result<(), PackError> {
    if !valid_name(dept) {
        return Err(PackError::BadName);
    }
    if let Some(r) = repo.filter(|r| !r.is_empty())
        && !valid_repo(r)
    {
        return Err(PackError::BadRepo(r.to_owned()));
    }
    if !valid_formula_id(id) {
        return Err(PackError::Station("formula id is invalid".to_owned()));
    }
    let login = if crate::profile::valid_login(login) { login } else { "" };
    append_line(&log_path(machine), &log_line(&iso_utc(now), login, dept, repo, id, event))
}

#[cfg(test)]
#[path = "station_test.rs"]
mod tests;

// ---- quick actions that run a script ----------------------------------------------------------

/// How long a quick action's script may run.
pub const QUICK_TIMEOUT: Duration = Duration::from_mins(1);
/// The most output (stdout then stderr) a quick run hands back.
pub const QUICK_OUTPUT_CAP: usize = 16 * 1024;

/// What a quick action's script did: `ok` is exit code 0; `output` is its stdout and stderr, capped.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct QuickRun {
    pub ok: bool,
    pub output: String,
}

/// The `exec.argv` of the quick action `id` in a pack's JSON; none when the action, `exec` or
/// `argv` is missing, or any argv entry is not a string.
#[must_use]
pub fn quick_exec_argv(pack_json: &str, dept: &str, id: &str) -> Option<Vec<String>> {
    let v: Value = serde_json::from_str(pack_json).ok()?;
    // The id the board gives it: its own `id`, else `quick.<department>.<index>` (station.mjs does the same).
    let action = v.get("quickActions")?.as_array()?.iter().enumerate().find(|(i, q)| {
        q.get("id").and_then(Value::as_str).map_or_else(|| format!("quick.{dept}.{i}") == id, |own| own == id)
    })?.1;
    let argv = action.get("exec")?.get("argv")?.as_array()?;
    argv.iter().map(|a| a.as_str().map(str::to_owned)).collect()
}

/// The same rule as kun's `station.mjs` `argvAllowed`: `node`, then a `.mjs` script that resolves
/// (after `~/` expansion, no `..`, symlinks followed) inside kun's checkout or `~/.claude`.
/// Returns the argv with the script canonical.
///
/// # Errors
/// A message when the argv is not allowed.
pub fn quick_argv_checked(argv: &[String], home: &Path, kun: &Path) -> Result<Vec<String>, String> {
    let Some(script) = argv.get(1) else {
        return Err("the command needs `node` and a script".to_owned());
    };
    if Path::new(script).extension().is_none_or(|e| e != "mjs") {
        return Err("the script must be a .mjs file".to_owned());
    }
    if Path::new(script).components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err("the script path may not contain `..`".to_owned());
    }
    health::safe_argv_under(argv, home, &[kun.to_path_buf(), home.join(".claude")])
}

/// `stdout` then `stderr`, cut to [`QUICK_OUTPUT_CAP`] bytes on a character boundary.
#[must_use]
pub fn cap_output(stdout: &str, stderr: &str) -> String {
    let mut s = String::from(stdout.trim_end());
    let err = stderr.trim_end();
    if !err.is_empty() {
        if !s.is_empty() {
            s.push('\n');
        }
        s.push_str(err);
    }
    if s.len() > QUICK_OUTPUT_CAP {
        let mut end = QUICK_OUTPUT_CAP;
        while !s.is_char_boundary(end) {
            end -= 1;
        }
        s.truncate(end);
    }
    s
}

/// Runs `argv` (already checked) with no shell in `cwd`; never takes anything from the webview.
async fn run_quick_argv(argv: &[String], cwd: &Path, timeout: Duration) -> Result<QuickRun, String> {
    let dirs = crate::driver::search_dirs();
    let node = dirs
        .iter()
        .map(|d| d.join("node"))
        .find(|p| p.is_file())
        .ok_or_else(|| "node was not found on this computer".to_owned())?;
    let mut cmd = crate::quiet::hidden(tokio::process::Command::new(node));
    cmd.args(&argv[1..])
        .current_dir(cwd)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true);
    if let Ok(path) = std::env::join_paths(&dirs) {
        cmd.env("PATH", path);
    }
    let out = tokio::time::timeout(timeout, cmd.output())
        .await
        .map_err(|_| format!("the action timed out after {} s", timeout.as_secs()))?
        .map_err(|e| format!("could not run the action: {e}"))?;
    Ok(QuickRun {
        ok: out.status.success(),
        output: cap_output(&String::from_utf8_lossy(&out.stdout), &String::from_utf8_lossy(&out.stderr)),
    })
}

/// Runs the quick action `id` of `dept` (its `exec.argv` from the pack, never from the caller).
/// The working folder is the repo's checkout when it is known and present, else the home folder.
///
/// # Errors
/// A message when the department or id is bad, the action has no `exec`, its argv is not allowed
/// or the script cannot start.
pub async fn run_quick(dept: &str, repo: Option<&str>, id: &str) -> Result<QuickRun, PackError> {
    if !valid_name(dept) {
        return Err(PackError::BadName);
    }
    if !valid_formula_id(id) {
        return Err(PackError::Station("action id is invalid".to_owned()));
    }
    let kun = kun_dir()?;
    let home = dirs::home_dir().ok_or(PackError::NoHome)?;
    let raw = fs::read_to_string(kun.join("departments").join(dept).join("pack.json"))
        .map_err(|_| PackError::Station("the department has no pack".to_owned()))?;
    let argv = quick_exec_argv(&raw, dept, id).ok_or_else(|| PackError::Station(format!("`{id}` is not a runnable action")))?;
    let argv = quick_argv_checked(&argv, &home, &kun).map_err(PackError::Station)?;
    let cwd = repo
        .filter(|r| valid_name(r))
        .and_then(|r| crate::repos::repos_root().ok().map(|root| root.join(r)))
        .filter(|p| p.is_dir())
        .unwrap_or(home);
    run_quick_argv(&argv, &cwd, QUICK_TIMEOUT).await.map_err(PackError::Station)
}
