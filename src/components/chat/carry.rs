//! `chat_carry` — continue a chat on another lane when Claude Code hit its usage limit.
//!
//! The Claude transcript becomes a budgeted handoff ([`carry_pure`]) that opens a NEW session on the lane
//! through the same `ask` path the chat uses (so the session is recorded, titled and gated like any other).
//! The new agent can read what was left out from the transcript path the handoff ends with.

use std::{
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

use serde::Serialize;
use serde_json::Value;
use tauri::ipc::{Channel, InvokeResponseBody};
use ts_rs::TS;

use super::carry_pure::{self, DEFAULT_BUDGET};
use super::types::ChatError;
use crate::{driver::DriverKind, pack, sessions};

/// What `chat_carry` returns: the new session, to open as `/?s=<id>`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "chat/types.ts")]
pub(crate) struct Carried {
    pub session: String,
}

/// The lane letters the person knows (`a`, `o`, `f`) as an agent. Anything else is rejected.
pub(super) fn lane_kind(lane: &str) -> Option<DriverKind> {
    match lane {
        "a" => Some(DriverKind::Agy),
        "o" => Some(DriverKind::Opencode),
        "f" => Some(DriverKind::Free),
        _ => None,
    }
}

/// A session id as the CLI writes it: letters, digits, dashes and underscores, never a path.
pub(super) fn valid_session(id: &str) -> bool {
    !id.is_empty() && id.len() <= 128 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// The CLI's `projects/` folder: `$CLAUDE_CONFIG_DIR/projects`, else `~/.claude/projects`.
fn projects_dir() -> Option<PathBuf> {
    match std::env::var_os("CLAUDE_CONFIG_DIR") {
        Some(p) if !p.is_empty() => Some(PathBuf::from(p).join("projects")),
        _ => dirs::home_dir().map(|h| h.join(".claude/projects")),
    }
}

/// The transcript of session `id` under `projects/<any folder>/<id>.jsonl`, the newest when several folders have one.
pub(super) fn find_transcript(projects: &Path, id: &str) -> Option<PathBuf> {
    if !valid_session(id) {
        return None;
    }
    std::fs::read_dir(projects)
        .ok()?
        .filter_map(Result::ok)
        .map(|d| d.path().join(format!("{id}.jsonl")))
        .filter_map(|p| Some((p.metadata().ok()?.modified().ok()?, p)))
        .max_by_key(|(at, _)| *at)
        .map(|(_, p)| p)
}

/// The transcript of session `id` on this computer.
pub(super) fn transcript_of(id: &str) -> Option<PathBuf> {
    find_transcript(&projects_dir()?, id)
}

/// The handoff for the transcript at `path`.
pub(super) fn handoff_for(path: &Path, budget: usize) -> Result<String, ChatError> {
    let raw = std::fs::read_to_string(path).map_err(|e| ChatError::Carry(e.to_string()))?;
    let items = carry_pure::parse(&raw);
    if items.is_empty() {
        return Err(ChatError::Carry("that session has nothing to carry".into()));
    }
    Ok(carry_pure::handoff(&items, &path.display().to_string(), budget))
}

/// What the run reported, read off the events it sent (the channel carries JSON).
#[derive(Debug, Default)]
struct Seen {
    session: Option<String>,
    error: Option<String>,
}

fn note(seen: &mut Seen, body: &InvokeResponseBody) {
    let v: Value = match body {
        InvokeResponseBody::Json(s) => serde_json::from_str(s).unwrap_or(Value::Null),
        InvokeResponseBody::Raw(_) => Value::Null,
    };
    match v["kind"].as_str() {
        Some("started" | "done") => {
            if let Some(s) = v["session"].as_str() {
                seen.session = Some(s.to_owned());
            }
            if v["kind"] == "done" && v["ok"] == false && seen.session.is_none() {
                seen.error = Some(v["result"].as_str().unwrap_or("the agent did not answer").to_owned());
            }
        }
        Some("error") => seen.error = Some(v["message"].as_str().unwrap_or("the agent failed").to_owned()),
        _ => {}
    }
}

/// `chat_carry` — continues session `session` (a Claude Code conversation) on lane `lane` (`a` Antigravity, `o`
/// opencode, `f` the free lane): builds a handoff of at most 16,000 tokens from its transcript (the original
/// request, the newest turns, command outcomes, the transcript path), opens a new session on the lane whose
/// first prompt is that handoff, waits for the agent's one-line acknowledgement and returns the new session id,
/// which the chat opens as `/?s=<id>`. The new session keeps the department, repo and block of the old one, and
/// stays private when the old one was (a private chat never leaves Claude: the lane refuses and this errors).
#[tauri::command]
pub(super) async fn chat_carry(session: String, lane: String) -> Result<Carried, ChatError> {
    let kind = lane_kind(&lane).ok_or_else(|| ChatError::Carry("a lane is a, o or f".into()))?;
    if !valid_session(&session) {
        return Err(ChatError::Carry("the session id is not valid".into()));
    }
    let id = session.clone();
    let (text, source) = tokio::task::spawn_blocking(move || {
        let path = projects_dir().and_then(|p| find_transcript(&p, &id)).ok_or_else(|| ChatError::Carry("no Claude transcript was found for that session".into()))?;
        let text = handoff_for(&path, DEFAULT_BUDGET)?;
        let source = pack::machine_dir().ok().and_then(|d| sessions::get_in(&d, &id).ok());
        Ok::<_, ChatError>((text, source))
    })
    .await
    .map_err(|e| ChatError::Carry(e.to_string()))??;
    let private = source.as_ref().is_some_and(|s| s.private);
    let title = source.as_ref().map(|s| format!("{} (on {lane})", s.title));
    let seen = Arc::new(Mutex::new(Seen::default()));
    let sink = Arc::clone(&seen);
    let channel: Channel<crate::driver::Event> = Channel::new(move |body| {
        if let Ok(mut s) = sink.lock() {
            note(&mut s, &body);
        }
        Ok(())
    });
    let job_id = format!("carry-{}", uuid_tail());
    super::ask::ask_turn(
        text,
        None,
        Some(kind),
        None,
        job_id,
        None,
        source.as_ref().and_then(|s| s.repo.clone()),
        None,
        None,
        None,
        None,
        None,
        title,
        source.as_ref().map(|s| s.department.clone()),
        source.as_ref().and_then(|s| s.sub.clone()),
        source.as_ref().and_then(|s| s.block.clone()),
        None,
        None,
        None,
        None,
        private.then_some(true),
        None,
        None,
        None,
        None,
        source.as_ref().map(|s| s.plain),
        channel,
    )
    .await?;
    let seen = seen.lock().map_err(|_| ChatError::Carry("the run was interrupted".into()))?;
    match (&seen.error, &seen.session) {
        (Some(e), _) => Err(ChatError::Carry(e.clone())),
        (None, Some(session)) => Ok(Carried { session: session.clone() }),
        (None, None) => Err(ChatError::Carry("the lane did not start a session".into())),
    }
}

fn uuid_tail() -> String {
    let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    format!("{n:x}")
}

#[cfg(test)]
#[path = "carry_test.rs"]
mod tests;
