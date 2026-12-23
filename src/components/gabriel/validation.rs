use std::path::Path;

use super::{config::MAX_ASK_CHARS, types::GabrielError};

// ── pure: validation ────────────────────────────────────────────────────────

/// The ask, trimmed: 1 to 4000 characters. A bare `next`, `status`, `stop` or `sweep` is refused: the script would read it as a subcommand.
pub(crate) fn clean_ask(raw: &str) -> Result<String, GabrielError> {
    let t = raw.trim();
    let n = t.chars().count();
    if n == 0 || n > MAX_ASK_CHARS || matches!(t, "next" | "status" | "results" | "stop" | "sweep") {
        return Err(GabrielError::BadAsk);
    }
    Ok(t.to_owned())
}

/// A repo name: `^[A-Za-z0-9_.-]{1,64}$`.
pub(crate) fn valid_repo(repo: &str) -> bool {
    (1..=64).contains(&repo.len()) && repo.chars().all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c))
}

/// A parent reference: `^[A-Za-z0-9_.-]+#[0-9]+$` (`kun#9`).
pub(crate) fn valid_parent(parent: &str) -> bool {
    let Some((repo, num)) = parent.split_once('#') else { return false };
    !repo.is_empty()
        && repo.len() <= 64
        && repo.chars().all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c))
        && !num.is_empty()
        && num.len() <= 9
        && num.chars().all(|c| c.is_ascii_digit())
}

/// A saved plan's id: the 16 hex characters `new_id` makes.
pub(crate) fn valid_plan_id(id: &str) -> bool {
    id.len() == 16 && id.chars().all(|c| c.is_ascii_digit() || ('a'..='f').contains(&c))
}

/// The arguments after the script for `plan`: flags first, then `--` and the ask, so an ask that starts
/// with dashes is never read as a flag.
pub(crate) fn plan_args(ask: &str, repo: Option<&str>, dry: bool, steps_file: Option<&Path>) -> Vec<String> {
    let mut a = vec!["plan".to_owned()];
    if let Some(r) = repo {
        a.extend(["--repo".into(), r.into()]);
    }
    if let Some(f) = steps_file {
        a.extend(["--steps-file".into(), f.to_string_lossy().into_owned()]);
    }
    if dry {
        a.push("--dry".into());
    }
    a.extend(["--json".into(), "--".into(), ask.into()]);
    a
}

/// The arguments after the script for `plan results`.
pub(crate) fn results_args(parent: &str) -> Vec<String> {
    ["plan", "results", "--json", "--", parent].map(String::from).to_vec()
}

/// The arguments after the script for `plan status`.
pub(crate) fn status_args(parent: &str) -> Vec<String> {
    ["plan", "status", "--json", "--", parent].map(String::from).to_vec()
}

/// The arguments after the script for `plan next`.
pub(crate) fn next_args(parent: &str) -> Vec<String> {
    ["plan", "next", "--json", "--", parent].map(String::from).to_vec()
}

/// The arguments after the script for `plan change`: the change is one argument after `--`, never a flag.
pub(crate) fn change_args(parent: &str, n: u32, text: &str) -> Vec<String> {
    ["plan", "change", "--json", "--", parent, &n.to_string(), text].map(String::from).to_vec()
}

/// The arguments after the script for `plan stop`: the step whose run was ended.
pub(crate) fn stop_args(step: &str) -> Vec<String> {
    ["plan", "stop", "--json", "--", step].map(String::from).to_vec()
}
