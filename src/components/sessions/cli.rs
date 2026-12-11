use std::{
    fs,
    io::Read as _,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

use super::{types::CliSession, validation::valid_id};

/// The most CLI sessions listed.
const CLI_CAP: usize = 30;
/// How much of a transcript is read to find its title. The first prompt sits behind the session-start
/// hooks' output (about 12 KB in practice), so a few KB would miss it.
const HEAD_BYTES: u64 = 32 * 1024;
const TITLE_CHARS: usize = 80;

/// The folder the CLI keeps `cwd`'s transcripts in under `projects/`: the path with every character
/// that is not an ASCII letter or digit turned into `-` (`/Users/abdout/kun` -> `-Users-abdout-kun`).
#[must_use]
pub fn project_slug(cwd: &Path) -> String {
    cwd.display()
        .to_string()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect()
}

/// The CLI's own `projects/` folder: `$CLAUDE_CONFIG_DIR/projects`, else `~/.claude/projects`.
fn cli_projects_dir() -> Option<PathBuf> {
    match std::env::var_os("CLAUDE_CONFIG_DIR") {
        Some(p) if !p.is_empty() => Some(PathBuf::from(p).join("projects")),
        _ => dirs::home_dir().map(|h| h.join(".claude/projects")),
    }
}

/// The text of a user line when it is something the person typed: not a meta line, not a side chain,
/// and not the CLI's own wrapper (`<command-name>`, `<local-command-caveat>`, interrupts).
fn typed_text(line: &str) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(line).ok()?;
    if v["type"] != "user" || v["isMeta"] == true || v["isSidechain"] == true {
        return None;
    }
    let content = &v["message"]["content"];
    let raw = match content {
        serde_json::Value::String(s) => s.clone(),
        serde_json::Value::Array(parts) => parts
            .iter()
            .filter(|p| p["type"] == "text")
            .filter_map(|p| p["text"].as_str())
            .collect::<Vec<_>>()
            .join(" "),
        _ => return None,
    };
    let one = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if one.is_empty() || one.starts_with('<') || one.starts_with("[Request interrupted") {
        return None;
    }
    let mut title: String = one.chars().take(TITLE_CHARS).collect();
    if one.chars().count() > TITLE_CHARS {
        title.pop();
        title.push('…');
    }
    Some(title)
}

/// The title of a transcript: its first typed prompt, found in the head of the file.
pub(crate) fn head_title(path: &Path) -> String {
    let mut head = Vec::new();
    let read = fs::File::open(path).and_then(|f| f.take(HEAD_BYTES).read_to_end(&mut head));
    if read.is_err() {
        return String::new();
    }
    // The cut can split a character or a line: lossy text, and a half line fails to parse and is skipped.
    String::from_utf8_lossy(&head)
        .lines()
        .find_map(typed_text)
        .unwrap_or_default()
}

/// The CLI's sessions for the folder `cwd` under `projects`, newest first, at most [`CLI_CAP`]. Read only:
/// a folder that is missing, or a file that cannot be read, simply yields less.
#[must_use]
pub fn cli_sessions_in(projects: &Path, cwd: &Path) -> Vec<CliSession> {
    let Ok(entries) = fs::read_dir(projects.join(project_slug(cwd))) else {
        return Vec::new();
    };
    let mut found: Vec<(String, u64, PathBuf)> = entries
        .filter_map(Result::ok)
        .filter_map(|e| {
            let path = e.path();
            let id = path.file_stem()?.to_str()?.to_owned();
            if path.extension()? != "jsonl" || !valid_id(&id) {
                return None;
            }
            let at = e.metadata().ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_secs();
            Some((id, at, path))
        })
        .collect();
    found.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    found.truncate(CLI_CAP);
    found
        .into_iter()
        .map(|(id, updated_at, path)| CliSession { title: head_title(&path), id, updated_at })
        .collect()
}

/// Whether the CLI has a transcript for session `id` in the folder `cwd` under `projects` (a session can
/// only be resumed from the folder it began in).
#[must_use]
pub fn cli_has_in(projects: &Path, cwd: &Path, id: &str) -> bool {
    valid_id(id) && projects.join(project_slug(cwd)).join(format!("{id}.jsonl")).is_file()
}

/// [`cli_has_in`] on this computer's own CLI folder.
#[must_use]
pub fn cli_has(cwd: &Path, id: &str) -> bool {
    cli_projects_dir().is_some_and(|p| cli_has_in(&p, cwd, id))
}

/// [`cli_sessions_in`] on this computer's own CLI folder.
#[must_use]
pub fn cli_sessions(cwd: &Path) -> Vec<CliSession> {
    cli_projects_dir().map_or_else(Vec::new, |p| cli_sessions_in(&p, cwd))
}
