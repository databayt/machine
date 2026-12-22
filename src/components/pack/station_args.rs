use std::collections::BTreeMap;

use super::{
    config::{MAX_FOCUS_CHARS, MAX_SLOT_CHARS, MAX_TEXT_CHARS},
    paths::valid_name,
    station_types::StationFocus,
    types::PackError,
};

/// A formula id: `video.production.plan`.
#[must_use]
pub fn valid_formula_id(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && !s.starts_with(['.', '-'])
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '-' | '_'))
        && !s.contains("..")
}

pub(super) fn valid_slot_key(s: &str) -> bool {
    !s.is_empty() && s.len() <= 32 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn valid_slot_value(s: &str) -> bool {
    s.chars().count() <= MAX_SLOT_CHARS && !s.chars().any(char::is_control)
}

pub(super) fn valid_repo(s: &str) -> bool {
    valid_name(s)
}

/// The leading arguments every call shares.
pub(super) fn common(dept: &str, repo: Option<&str>, login: &str) -> Result<Vec<String>, PackError> {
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

pub(super) fn set_args(set: &BTreeMap<String, String>) -> Result<Vec<String>, PackError> {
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

/// The text the switch reads: trimmed, at most [`MAX_TEXT_CHARS`], and without leading dashes so it
/// can never read as a flag. `None` when nothing is left.
#[must_use]
pub fn clean_text(text: &str) -> Option<String> {
    let t: String = text
        .trim()
        .trim_start_matches('-')
        .trim_start()
        .chars()
        // A line break parts two words: dropped, "video\nI want" would read as "videoI want" and match nothing.
        .map(|c| if c.is_control() { ' ' } else { c })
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
