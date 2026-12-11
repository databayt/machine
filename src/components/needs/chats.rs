//! Chats that wait: the tail of each recent session's CLI transcript, and the stored agent limits.

use std::{
    fs,
    io::{Read as _, Seek as _, SeekFrom},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use crate::{chat::ready, sessions};

use super::types::{Need, NeedsView};

/// Sessions older than this are not looked at.
const RECENT_SECS: u64 = 7 * 24 * 3600;
/// The most sessions read.
const MAX_SESSIONS: usize = 30;
/// How much of a transcript's end is read.
const TAIL_BYTES: u64 = 128 * 1024;
/// A limit with no known end counts for this long (the ready store's own default).
const LIMIT_SECS: u64 = 3600;
const FENCE: &str = "```kun-questions";

fn now_secs() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

fn projects_dir() -> Option<PathBuf> {
    match std::env::var_os("CLAUDE_CONFIG_DIR") {
        Some(p) if !p.is_empty() => Some(PathBuf::from(p).join("projects")),
        _ => dirs::home_dir().map(|h| h.join(".claude/projects")),
    }
}

/// The transcript of session `id`, in whichever project folder the CLI put it.
fn transcript(projects: &Path, id: &str) -> Option<PathBuf> {
    fs::read_dir(projects)
        .ok()?
        .filter_map(Result::ok)
        .map(|e| e.path().join(format!("{id}.jsonl")))
        .find(|p| p.is_file())
}

/// What the last turn of a transcript ended on.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Last {
    /// The agent's last words carry a `kun-questions` block, or end on a question mark.
    Question,
    /// Anything else: running, finished, or a tool still pending.
    Other,
}

/// Reads the end of a transcript. Only an assistant line that is the very last real line and holds text
/// and no tool call can be a question; a later user line or tool call means the run went on.
pub(super) fn last_turn(tail: &str) -> Last {
    for line in tail.lines().rev() {
        let Ok(v) = serde_json::from_str::<serde_json::Value>(line) else { continue };
        let kind = v["type"].as_str().unwrap_or_default();
        if !matches!(kind, "user" | "assistant") || v["isSidechain"] == true || v["isMeta"] == true {
            continue;
        }
        if kind == "user" {
            return Last::Other;
        }
        let Some(parts) = v["message"]["content"].as_array() else { return Last::Other };
        if parts.iter().any(|p| p["type"] == "tool_use") {
            return Last::Other;
        }
        let text: String = parts.iter().filter(|p| p["type"] == "text").filter_map(|p| p["text"].as_str()).collect::<Vec<_>>().join("\n");
        let t = text.trim_end();
        return if t.contains(FENCE) || t.ends_with('?') || t.ends_with('؟') { Last::Question } else { Last::Other };
    }
    Last::Other
}

fn read_tail(path: &Path) -> Option<String> {
    let mut f = fs::File::open(path).ok()?;
    let len = f.metadata().ok()?.len();
    let start = len.saturating_sub(TAIL_BYTES);
    f.seek(SeekFrom::Start(start)).ok()?;
    let mut buf = Vec::new();
    f.read_to_end(&mut buf).ok()?;
    // The cut can split a line or a character: the half line fails to parse and is skipped.
    Some(String::from_utf8_lossy(&buf).into_owned())
}

/// The recent sessions that wait on a question, newest first.
pub(super) fn questions_in(machine: &Path, projects: &Path, now: u64) -> Result<Vec<Need>, String> {
    let all = sessions::list_in(machine).map_err(|e| e.to_string())?;
    Ok(all
        .into_iter()
        .filter(|s| now.saturating_sub(s.updated_at) <= RECENT_SECS)
        .take(MAX_SESSIONS)
        .filter_map(|s| {
            let tail = read_tail(&transcript(projects, &s.id)?)?;
            (last_turn(&tail) == Last::Question).then(|| Need {
                id: format!("chat:{}", s.id),
                kind: "chat-question".into(),
                title: s.title,
                source: s.department,
                at: s.updated_at,
                session: Some(s.id),
                url: None,
            })
        })
        .collect())
}

/// The agents that stopped on a usage limit and have not been tried since.
pub(super) fn limits_in(machine: &Path, now: u64) -> Vec<Need> {
    ready::read_in(machine)
        .into_iter()
        .filter(|(target, s)| target.starts_with("agent:") && s.state == ready::State::Limit && now.saturating_sub(s.at) < LIMIT_SECS)
        .map(|(target, s)| Need {
            id: format!("limit:{target}"),
            kind: "chat-limit".into(),
            title: s.until.unwrap_or_default(),
            source: target,
            at: s.at,
            session: None,
            url: None,
        })
        .collect()
}

pub(super) fn waiting_now() -> NeedsView {
    let (Ok(machine), Some(projects)) = (crate::pack::machine_dir(), projects_dir()) else {
        return NeedsView { items: Vec::new(), reason: Some("no home folder".into()) };
    };
    let now = now_secs();
    let mut items = limits_in(&machine, now);
    let reason = match questions_in(&machine, &projects, now) {
        Ok(q) => {
            items.extend(q);
            None
        }
        Err(e) => Some(e),
    };
    NeedsView { items, reason }
}
