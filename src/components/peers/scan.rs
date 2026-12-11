//! Which sessions exist: the Machine chats in `sessions.json` plus the Claude Code transcripts under `projects/`.
//! A private session (a chat that cited a CRM record) is not here at all: not listed, not found, not readable.

use std::{
    collections::HashSet,
    fs,
    io::{Read as _, Seek as _, SeekFrom},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use super::{
    config::{CLI_MAX, LIVE_SECS, MACHINE_MAX, QUERY_MAX, WINDOW_SECS},
    types::Peer,
};
use crate::{door::bus::agent_id, sessions};

/// The two folders everything is read from; a test points them at a temp folder.
#[derive(Clone)]
pub(super) struct Dirs {
    pub(super) machine: PathBuf,
    pub(super) projects: PathBuf,
}

impl Dirs {
    pub(super) fn real() -> Option<Self> {
        let projects = match std::env::var_os("CLAUDE_CONFIG_DIR") {
            Some(p) if !p.is_empty() => PathBuf::from(p).join("projects"),
            _ => dirs::home_dir()?.join(".claude/projects"),
        };
        Some(Self { machine: crate::pack::machine_dir().ok()?, projects })
    }
}

pub(super) fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// A session id as the CLI writes it: letters, digits, dashes and underscores, never a path.
pub(super) fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 128 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub(super) struct Transcript {
    pub(super) id: String,
    pub(super) path: PathBuf,
    pub(super) at: u64,
}

fn at_of(path: &Path) -> Option<u64> {
    Some(path.metadata().ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_secs())
}

/// Every transcript under `projects/<folder>/<id>.jsonl` (a subagent's `agent-*` file is not a session).
fn transcripts(projects: &Path) -> Vec<Transcript> {
    let Ok(folders) = fs::read_dir(projects) else { return Vec::new() };
    let mut all = Vec::new();
    for folder in folders.filter_map(Result::ok).filter(|f| f.path().is_dir()) {
        let Ok(files) = fs::read_dir(folder.path()) else { continue };
        for file in files.filter_map(Result::ok) {
            let path = file.path();
            let id = path.file_stem().and_then(|s| s.to_str()).unwrap_or_default().to_owned();
            if path.extension().is_none_or(|e| e != "jsonl") || !valid_id(&id) || id.starts_with("agent-") {
                continue;
            }
            if let Some(at) = at_of(&path) {
                all.push(Transcript { id, path, at });
            }
        }
    }
    all
}

/// The newest transcript of session `id`, whichever folder it is in.
pub(super) fn find_transcript(projects: &Path, id: &str) -> Option<Transcript> {
    if !valid_id(id) {
        return None;
    }
    fs::read_dir(projects)
        .ok()?
        .filter_map(Result::ok)
        .map(|d| d.path().join(format!("{id}.jsonl")))
        .filter_map(|path| Some(Transcript { id: id.to_owned(), at: at_of(&path)?, path }))
        .max_by_key(|t| t.at)
}

/// The last `max` bytes of a file as text, from a whole line (a cut first line is dropped).
pub(super) fn tail(path: &Path, max: u64) -> Option<String> {
    let mut file = fs::File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    let cut = len > max;
    if cut {
        file.seek(SeekFrom::Start(len - max)).ok()?;
    }
    let mut bytes = Vec::new();
    file.take(max).read_to_end(&mut bytes).ok()?;
    let text = String::from_utf8_lossy(&bytes).into_owned();
    Some(if cut { text.split_once('\n').map_or_else(String::new, |(_, rest)| rest.to_owned()) } else { text })
}

/// The folder a transcript's session ran in, read off its first lines: its last path part is the repo.
fn head_repo(path: &Path) -> Option<String> {
    let head = tail_head(path)?;
    head.lines().find_map(|l| {
        let v: serde_json::Value = serde_json::from_str(l).ok()?;
        let cwd = v["cwd"].as_str()?;
        Path::new(cwd).file_name()?.to_str().map(str::to_owned)
    })
}

fn tail_head(path: &Path) -> Option<String> {
    let mut bytes = Vec::new();
    fs::File::open(path).ok()?.take(64 * 1024).read_to_end(&mut bytes).ok()?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

fn live(at: u64, now: u64) -> bool {
    now.saturating_sub(at) < LIVE_SECS
}

fn machine_peer(s: &sessions::Session, t: Option<&Transcript>, now: u64) -> Peer {
    let updated_at = s.updated_at.max(t.map_or(0, |t| t.at));
    Peer {
        id: s.id.clone(),
        title: s.title.clone(),
        lane: agent_id(s.driver).to_owned(),
        repo: s.repo.clone(),
        live: live(updated_at, now),
        updated_at,
        transcript: t.map(|t| t.path.display().to_string()),
    }
}

fn cli_peer(t: &Transcript, now: u64) -> Peer {
    Peer {
        id: t.id.clone(),
        title: sessions::head_title(&t.path),
        lane: "claude-cli".to_owned(),
        repo: head_repo(&t.path),
        live: live(t.at, now),
        updated_at: t.at,
        transcript: Some(t.path.display().to_string()),
    }
}

/// Why a session cannot be used. The words are the same for "private" and "unknown": a refusal never confirms
/// that a private session exists.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Missing {
    NoSuchSession,
    Unreadable,
}

impl Missing {
    pub(super) fn text(&self) -> &'static str {
        match self {
            Self::NoSuchSession => "no such session",
            Self::Unreadable => "the session list could not be read",
        }
    }
}

/// The recorded Machine sessions that are not private. A list that cannot be read is an error, never an
/// empty list: a damaged record must not let a private chat through as a transcript file.
fn recorded(dir: &Path) -> Result<Vec<sessions::Session>, Missing> {
    sessions::list_in(dir).map_err(|_| Missing::Unreadable)
}

/// The session `id`, as a peer; `machine` is true when Machine recorded it.
pub(super) fn find(dirs: &Dirs, id: &str, now: u64) -> Result<(Peer, bool), Missing> {
    if !valid_id(id) {
        return Err(Missing::NoSuchSession);
    }
    let all = recorded(&dirs.machine)?;
    if let Some(s) = all.iter().find(|s| s.id == id) {
        if s.private {
            return Err(Missing::NoSuchSession);
        }
        return Ok((machine_peer(s, find_transcript(&dirs.projects, id).as_ref(), now), true));
    }
    let t = find_transcript(&dirs.projects, id).ok_or(Missing::NoSuchSession)?;
    Ok((cli_peer(&t, now), false))
}

/// The sessions that match `query` (title, repo, lane or id, case ignored), newest first: the Machine chats, then
/// the Claude Code sessions of the last seven days that Machine did not start.
pub(super) fn list(dirs: &Dirs, query: Option<&str>, now: u64) -> Vec<Peer> {
    let Ok(all) = recorded(&dirs.machine) else { return Vec::new() };
    let found = transcripts(&dirs.projects);
    let known: HashSet<&str> = all.iter().map(|s| s.id.as_str()).collect();
    let mut peers: Vec<Peer> = all
        .iter()
        .filter(|s| !s.private)
        .take(MACHINE_MAX)
        .map(|s| machine_peer(s, found.iter().filter(|t| t.id == s.id).max_by_key(|t| t.at), now))
        .collect();
    let mut cli: Vec<&Transcript> = found.iter().filter(|t| !known.contains(t.id.as_str()) && now.saturating_sub(t.at) <= WINDOW_SECS).collect();
    cli.sort_by(|a, b| b.at.cmp(&a.at).then_with(|| a.id.cmp(&b.id)));
    peers.extend(cli.into_iter().take(CLI_MAX).map(|t| cli_peer(t, now)));
    if let Some(q) = query.map(|q| q.chars().take(QUERY_MAX).collect::<String>().to_lowercase()).filter(|q| !q.trim().is_empty()) {
        let q = q.trim();
        peers.retain(|p| [&p.title, &p.lane, &p.id].into_iter().chain(p.repo.as_ref()).any(|f| f.to_lowercase().contains(q)));
    }
    peers.sort_by(|a, b| b.updated_at.cmp(&a.updated_at).then_with(|| a.id.cmp(&b.id)));
    peers
}
