//! What the person is focused on when they ask for a rewrite.

use crate::pack;

use super::types::RefineFocus;

/// The longest focus text put into the prompt, in characters.
const FOCUS_TEXT_CHARS: usize = 200;

/// Free text for one line of the prompt: controls and runs of spaces collapsed, at most [`FOCUS_TEXT_CHARS`].
fn focus_text(s: &str) -> Option<String> {
    let t: String = s
        .split(|c: char| c.is_control() || c.is_whitespace())
        .filter(|w| !w.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(FOCUS_TEXT_CHARS)
        .collect();
    let t = t.trim().to_owned();
    (!t.is_empty()).then_some(t)
}

/// A folder inside the repo: relative, no `..`, no control characters.
fn focus_path(s: &str) -> Option<String> {
    let t = s.trim().trim_end_matches('/');
    let ok = !t.is_empty()
        && t.chars().count() <= FOCUS_TEXT_CHARS
        && !t.starts_with(['/', '\\', '~'])
        && !t.split(['/', '\\']).any(|p| p == "..")
        && !t.chars().any(char::is_control);
    ok.then(|| t.to_owned())
}

/// The folder to read for a focus: its block's path, when valid.
pub(super) fn focus_block_path(focus: Option<&RefineFocus>) -> Option<String> {
    focus?.block_path.as_deref().and_then(focus_path)
}

/// The one line that says what the person is working on, from the fields that are present and valid; none when
/// nothing is.
pub(super) fn focus_line(focus: Option<&RefineFocus>) -> Option<String> {
    let f = focus?;
    let mut parts: Vec<String> = Vec::new();
    if let Some(sub) = f.sub.as_deref().filter(|s| pack::valid_name(s)) {
        parts.push(format!("sub-department {sub}"));
    }
    if let Some(block) = f.block.as_deref().filter(|b| pack::valid_name(b)) {
        parts.push(match focus_block_path(Some(f)) {
            Some(path) => format!("block {block} (path {path})"),
            None => format!("block {block}"),
        });
    }
    if let Some(issue) = f.issue_ref.as_deref().filter(|i| pack::station::valid_issue_ref(i)) {
        parts.push(match f.issue_title.as_deref().and_then(focus_text) {
            Some(title) => format!("issue {issue} \"{}\"", title.replace('"', "'")),
            None => format!("issue {issue}"),
        });
    }
    let goal = f.sprint_goal.as_deref().and_then(focus_text);
    match (f.sprint_number.filter(|n| *n > 0), goal) {
        (Some(n), Some(g)) => parts.push(format!("sprint {n} — {g}")),
        (Some(n), None) => parts.push(format!("sprint {n}")),
        (None, Some(g)) => parts.push(format!("sprint goal — {g}")),
        (None, None) => {}
    }
    (!parts.is_empty()).then(|| format!("Working context: {}.", parts.join("; ")))
}
