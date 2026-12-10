//! The brief a seat gets on the first ask of a thread: public-safe by construction. It names what the app knows
//! by name only (the context line, built elsewhere), and adds a repo's file tree and its CLAUDE.md excerpt only
//! when kun's registry says the repo is public. Never the awareness block, issue bodies, company state or a path
//! outside the repo.

use std::{
    fmt::Write as _,
    path::Path,
    process::{Command, Stdio},
};

/// The whole brief, in bytes.
pub(super) const BRIEF_MAX_BYTES: usize = 12 * 1024;
const TREE_MAX_ENTRIES: usize = 120;
const EXCERPT_MAX_CHARS: usize = 4000;
/// Where a repo's own instructions live, first one that exists.
const NOTES: [&str; 3] = ["CLAUDE.md", "AGENTS.md", ".claude/CLAUDE.md"];

pub(super) const INTRO: &str = "Context from the Kun app. The answer will be continued in Claude Code; when asked to 'write the prompt', write a self-contained prompt for Claude Code.";

/// True only when the registry lists `repo` with `"visibility": "public"`. Anything else (private, unlisted,
/// unreadable) is not public.
pub(super) fn is_public(registry_json: &str, repo: &str) -> bool {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(registry_json) else { return false };
    let Some(groups) = v["repositories"].as_object() else { return false };
    groups.values().filter_map(|g| g.as_array()).flatten().any(|r| r["id"] == repo && r["visibility"] == "public")
}

/// Tracked paths cut to two levels (`a/b/c.ts` becomes `a/b/`), without secrets-looking names, at most 120.
pub(super) fn tree_of(paths: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for path in paths.split(['\n', '\0']).map(str::trim).filter(|p| !p.is_empty()) {
        if path.split('/').any(|part| part.starts_with(".env") || part.starts_with('.') && part.contains("secret")) || path.starts_with('/') || path.contains("..") {
            continue;
        }
        let parts: Vec<&str> = path.split('/').collect();
        let entry = if parts.len() > 2 { format!("{}/{}/", parts[0], parts[1]) } else { path.to_owned() };
        if !out.contains(&entry) {
            out.push(entry);
        }
        if out.len() >= TREE_MAX_ENTRIES {
            break;
        }
    }
    out
}

/// The brief text for these parts, within `budget` bytes: the tree is trimmed first, then the excerpt, and what
/// still does not fit is dropped (an empty brief when even the intro does not).
pub(super) fn compose(repo: Option<&str>, tree: &[String], excerpt: Option<&str>, budget: usize) -> String {
    let budget = budget.min(BRIEF_MAX_BYTES);
    let mut tree = tree.to_vec();
    let mut excerpt = excerpt.map(str::to_owned).filter(|e| !e.trim().is_empty());
    let render = |tree: &[String], excerpt: Option<&str>| {
        let mut out = INTRO.to_owned();
        if let Some(repo) = repo.filter(|_| !tree.is_empty() || excerpt.is_some()) {
            if !tree.is_empty() {
                let _ = write!(out, "\n\nFiles in {repo} (two levels):\n{}", tree.join("\n"));
            }
            if let Some(e) = excerpt {
                let _ = write!(out, "\n\nFrom {repo}'s own instructions:\n{e}");
            }
        }
        out
    };
    while render(&tree, excerpt.as_deref()).len() > budget && !tree.is_empty() {
        tree.pop();
    }
    while render(&tree, excerpt.as_deref()).len() > budget {
        let Some(e) = excerpt.take() else { break };
        let keep = e.chars().count() / 2;
        if keep > 0 {
            excerpt = Some(e.chars().take(keep).collect());
        }
    }
    let text = render(&tree, excerpt.as_deref());
    if text.len() <= budget { text } else { String::new() }
}

/// The first ~4,000 characters of a repo's instructions file (a plain file inside the repo, never a link).
fn excerpt_of(dir: &Path) -> Option<String> {
    NOTES.iter().find_map(|name| {
        let path = dir.join(name);
        let meta = std::fs::symlink_metadata(&path).ok()?;
        if !meta.is_file() {
            return None;
        }
        let text = std::fs::read_to_string(path).ok()?;
        Some(text.chars().take(EXCERPT_MAX_CHARS).collect::<String>()).filter(|t| !t.trim().is_empty())
    })
}

fn tracked(dir: &Path) -> String {
    Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["ls-files", "-z"])
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default()
}

/// The brief for a first ask in `repo` (at `repo_dir`), within `budget` bytes. Blocking: reads the registry, runs
/// `git ls-files`, reads one file. A repo that is not provably public adds nothing but the intro line.
pub(super) fn build(repo: Option<&str>, repo_dir: Option<&Path>, registry_json: Option<&str>, budget: usize) -> String {
    let public = matches!((repo, registry_json), (Some(r), Some(j)) if is_public(j, r));
    match (repo, repo_dir) {
        (Some(_), Some(dir)) if public => compose(repo, &tree_of(&tracked(dir)), excerpt_of(dir).as_deref(), budget),
        _ => compose(None, &[], None, budget),
    }
}

/// [`build`] for the real registry in kun's checkout.
pub(super) fn build_here(repo: Option<&str>, root: &Path, budget: usize) -> String {
    let registry = std::fs::read_to_string(crate::engine::kun_dir().join(".claude/memory/repositories.json")).ok();
    let dir = repo.map(|r| root.join(r));
    build(repo, dir.as_deref(), registry.as_deref(), budget)
}

/// The seat's prompt: the brief (first ask of a thread only), then the person's words under the names-only context line.
pub(super) fn seat_text(prompt: &str, context: Option<&str>, brief: Option<&str>) -> String {
    let said = super::prompt::with_context(prompt.to_owned(), context);
    match brief.filter(|b| !b.is_empty()) {
        Some(b) => format!("{b}\n\n{said}"),
        None => said,
    }
}

/// The brief of a thread's first ask, or none when the thread is already going. Blocking.
pub(super) fn first_brief(thread: &str, repo: Option<&str>, root: &Path, prompt: &str, context: Option<&str>) -> Option<String> {
    if !crate::brainstorm::is_fresh(thread) {
        return None;
    }
    let rest = super::prompt::with_context(prompt.to_owned(), context).len() + 2;
    Some(build_here(repo, root, crate::brainstorm::MAX_PROMPT_BYTES.saturating_sub(rest)))
}

/// [`first_brief`] off the async thread, for the ask of `thread` (none: no thread, or private work).
pub(super) async fn brief_for(thread: Option<&str>, repo: Option<&str>, root: &Path, prompt: &str, context: Option<&str>) -> Option<String> {
    let (t, repo, root) = (thread?.to_owned(), repo.map(str::to_owned), root.to_path_buf());
    let (prompt, line) = (prompt.to_owned(), context.map(str::to_owned));
    tokio::task::spawn_blocking(move || first_brief(&t, repo.as_deref(), &root, &prompt, line.as_deref())).await.ok().flatten()
}

/// The thread id of an ask: kept only for a web seat, and rejected when it is not 1 to 80 of `[A-Za-z0-9_-]`.
pub(super) fn thread_of(thread: Option<String>, is_seat: bool) -> Result<Option<String>, super::types::ChatError> {
    match thread.filter(|_| is_seat) {
        Some(t) if crate::brainstorm::valid_thread_id(&t) => Ok(Some(t)),
        Some(_) => Err(super::types::ChatError::BadThread),
        None => Ok(None),
    }
}

#[cfg(test)]
#[path = "seat_brief_test.rs"]
mod tests;
