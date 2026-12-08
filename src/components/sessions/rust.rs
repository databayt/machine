//! sessions — the list of conversations, kept in `~/.kun/machine/sessions.json`.
//!
//! The agent CLIs own the transcripts; machine only remembers which sessions it started
//! (id, title, department, driver) so a teammate can reopen one. Writes are atomic.

use std::{
    fs,
    io::{self, Read as _},
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use ts_rs::TS;

use crate::driver::DriverKind;

/// One remembered conversation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "sessions/types.ts")]
pub struct Session {
    pub id: String,
    pub title: String,
    pub department: String,
    /// The repository the run was limited to; absent for "all repos" and for older sessions.
    #[serde(default)]
    pub repo: Option<String>,
    pub driver: DriverKind,
    /// The task id / issue ref the chat ran for; absent for chats outside a task and for older sessions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub task: Option<String>,
    /// The sub-department the chat ran under (a lowercase keyword); absent for older sessions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub sub: Option<String>,
    /// The repository block the chat is about (a lowercase keyword); absent for older sessions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub block: Option<String>,
    /// The chat cited private data (a CRM record) at some point: every later run of it is private. Absent for older sessions.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[ts(skip)]
    pub private: bool,
    #[ts(type = "number")]
    pub created_at: u64,
    #[ts(type = "number")]
    pub updated_at: u64,
}

#[derive(Debug, thiserror::Error)]
pub enum SessionsError {
    #[error("session id is invalid")]
    BadId,
    #[error("title must be 1 to 120 characters")]
    BadTitle,
    #[error("no such session")]
    NotFound,
    #[error("could not find the home folder")]
    NoHome,
    #[error("sessions.json is damaged ({0}); fix or delete it")]
    Corrupt(String),
    #[error("{0}")]
    Io(#[from] io::Error),
}

impl Serialize for SessionsError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct File {
    #[serde(default)]
    sessions: Vec<Session>,
}

/// One writer at a time inside the process; the rename keeps readers safe from half-files.
static LOCK: Mutex<()> = Mutex::new(());

fn machine_dir() -> Result<PathBuf, SessionsError> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Ok(PathBuf::from(p).join("machine")),
        _ => dirs::home_dir()
            .map(|h| h.join(".kun/machine"))
            .ok_or(SessionsError::NoHome),
    }
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

fn read(dir: &Path) -> Result<Vec<Session>, SessionsError> {
    match fs::read_to_string(dir.join("sessions.json")) {
        Ok(s) => serde_json::from_str::<File>(&s)
            .map(|f| f.sessions)
            .map_err(|e| SessionsError::Corrupt(e.to_string())),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(e.into()),
    }
}

fn write(dir: &Path, sessions: Vec<Session>) -> Result<(), SessionsError> {
    fs::create_dir_all(dir)?;
    let json = serde_json::to_string_pretty(&File { sessions })
        .map_err(|e| SessionsError::Corrupt(e.to_string()))?;
    let tmp = dir.join("sessions.json.tmp");
    fs::write(&tmp, json)?;
    fs::rename(&tmp, dir.join("sessions.json"))?;
    Ok(())
}

fn locked<T>(f: impl FnOnce() -> Result<T, SessionsError>) -> Result<T, SessionsError> {
    let _guard = LOCK
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    f()
}

/// Newest first.
///
/// # Errors
/// When the file cannot be read or is damaged.
pub fn list_in(dir: &Path) -> Result<Vec<Session>, SessionsError> {
    let mut all = locked(|| read(dir))?;
    all.sort_by_key(|s| std::cmp::Reverse(s.updated_at));
    Ok(all)
}

/// # Errors
/// When the id is unknown or the file cannot be read.
pub fn get_in(dir: &Path, id: &str) -> Result<Session, SessionsError> {
    list_in(dir)?
        .into_iter()
        .find(|s| s.id == id)
        .ok_or(SessionsError::NotFound)
}

/// Adds the session, or bumps `updated_at` on one that exists (its title, department and repo are kept).
/// A `task`, `sub` or `block` is recorded when the session has none yet; a later touch without one never erases it.
///
/// # Errors
/// On a bad id or title, or a file failure.
#[allow(clippy::too_many_arguments)] // one named field per thing a run records
pub fn upsert_in(
    dir: &Path,
    id: &str,
    title: &str,
    department: &str,
    repo: Option<&str>,
    driver: DriverKind,
    task: Option<&str>,
    sub: Option<&str>,
    block: Option<&str>,
) -> Result<Session, SessionsError> {
    if !valid_id(id) {
        return Err(SessionsError::BadId);
    }
    let title = clean_title(title)?;
    locked(|| {
        let mut all = read(dir)?;
        let at = now();
        let session = if let Some(s) = all.iter_mut().find(|s| s.id == id) {
            s.updated_at = at;
            if s.task.is_none() {
                s.task = task.and_then(clean_task);
            }
            if s.sub.is_none() {
                s.sub = sub.and_then(clean_keyword);
            }
            if s.block.is_none() {
                s.block = block.and_then(clean_keyword);
            }
            s.clone()
        } else {
            let s = Session {
                id: id.into(),
                title,
                department: department.into(),
                repo: repo.map(Into::into),
                driver,
                task: task.and_then(clean_task),
                sub: sub.and_then(clean_keyword),
                block: block.and_then(clean_keyword),
                private: false,
                created_at: at,
                updated_at: at,
            };
            all.push(s.clone());
            s
        };
        write(dir, all)?;
        Ok(session)
    })
}

/// Marks the session private for good: a later run that resumes it is private whatever the request says.
///
/// # Errors
/// On a bad id, an unknown id, or a file failure.
pub fn mark_private_in(dir: &Path, id: &str) -> Result<(), SessionsError> {
    if !valid_id(id) {
        return Err(SessionsError::BadId);
    }
    locked(|| {
        let mut all = read(dir)?;
        let s = all.iter_mut().find(|s| s.id == id).ok_or(SessionsError::NotFound)?;
        if !s.private {
            s.private = true;
            write(dir, all)?;
        }
        Ok(())
    })
}

/// Whether the recorded session is private. A session with no record is not; a record that cannot be read counts as
/// private, so a damaged file never lets private work move to a free route.
#[must_use]
pub fn is_private_in(dir: &Path, id: &str) -> bool {
    match get_in(dir, id) {
        Ok(s) => s.private,
        Err(SessionsError::NotFound | SessionsError::BadId) => false,
        Err(_) => true,
    }
}

/// [`mark_private_in`] on the app's own folder.
///
/// # Errors
/// See [`mark_private_in`].
pub fn mark_private(id: &str) -> Result<(), SessionsError> {
    mark_private_in(&machine_dir()?, id)
}

/// [`is_private_in`] on the app's own folder.
#[must_use]
pub fn is_private(id: &str) -> bool {
    machine_dir().is_ok_and(|d| is_private_in(&d, id))
}

/// # Errors
/// On a bad title, an unknown id, or a file failure.
pub fn rename_in(dir: &Path, id: &str, title: &str) -> Result<Session, SessionsError> {
    let title = clean_title(title)?;
    locked(|| {
        let mut all = read(dir)?;
        let s = all
            .iter_mut()
            .find(|s| s.id == id)
            .ok_or(SessionsError::NotFound)?;
        s.title = title;
        let out = s.clone();
        write(dir, all)?;
        Ok(out)
    })
}

/// Re-files a session: OVERWRITES its sub-department and block (`None`, or a value that is not a
/// keyword, clears the field).
///
/// # Errors
/// On an unknown id or a file failure.
pub fn set_context_in(dir: &Path, id: &str, sub: Option<&str>, block: Option<&str>) -> Result<Session, SessionsError> {
    locked(|| {
        let mut all = read(dir)?;
        let s = all
            .iter_mut()
            .find(|s| s.id == id)
            .ok_or(SessionsError::NotFound)?;
        s.sub = sub.and_then(clean_keyword);
        s.block = block.and_then(clean_keyword);
        let out = s.clone();
        write(dir, all)?;
        Ok(out)
    })
}

/// # Errors
/// On an unknown id or a file failure.
pub fn delete_in(dir: &Path, id: &str) -> Result<(), SessionsError> {
    locked(|| {
        let mut all = read(dir)?;
        let before = all.len();
        all.retain(|s| s.id != id);
        if all.len() == before {
            return Err(SessionsError::NotFound);
        }
        write(dir, all)
    })
}

/// A task id / issue ref (`kun#12`, a task id): at most 128 characters of `[A-Za-z0-9_.#:/-]`; anything else is dropped.
fn clean_task(raw: &str) -> Option<String> {
    let t = raw.trim();
    let ok = !t.is_empty()
        && t.len() <= 128
        && t.chars().all(|c| c.is_ascii_alphanumeric() || "_.#:/-".contains(c));
    ok.then(|| t.to_owned())
}

/// A sub-department or block word: 1 to 48 characters of `[a-z0-9-]`; anything else is dropped.
#[must_use]
pub fn clean_keyword(raw: &str) -> Option<String> {
    let t = raw.trim();
    let ok = !t.is_empty()
        && t.len() <= 48
        && t.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    ok.then(|| t.to_owned())
}

fn clean_title(title: &str) -> Result<String, SessionsError> {
    let t = title.split_whitespace().collect::<Vec<_>>().join(" ");
    let n = t.chars().count();
    if n == 0 || t.chars().any(char::is_control) {
        return Err(SessionsError::BadTitle);
    }
    Ok(if n > 120 {
        t.chars().take(120).collect()
    } else {
        t
    })
}

/// One conversation of the Claude CLI itself, as its transcript folder lists it: the sessions a
/// person started in a terminal inside the repo, which the app can pick up again.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "sessions/types.ts", rename_all = "camelCase")]
pub struct CliSession {
    pub id: String,
    /// The first thing the person typed, one line, at most 80 characters (empty when it is not in the head of the file).
    pub title: String,
    /// The transcript's last write, in seconds since the epoch.
    #[ts(type = "number")]
    pub updated_at: u64,
}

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
fn head_title(path: &Path) -> String {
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

/// Called by chat when a run reports its session id.
///
/// # Errors
/// See [`upsert_in`].
#[allow(clippy::too_many_arguments)] // mirrors `upsert_in`
pub fn touch(
    id: &str,
    title: &str,
    department: &str,
    repo: Option<&str>,
    driver: DriverKind,
    task: Option<&str>,
    sub: Option<&str>,
    block: Option<&str>,
) -> Result<Session, SessionsError> {
    upsert_in(&machine_dir()?, id, title, department, repo, driver, task, sub, block)
}

/// The agent a recorded session was started on; `None` when the app has no record of it.
#[must_use]
pub fn driver_of(id: &str) -> Option<DriverKind> {
    get_in(&machine_dir().ok()?, id).ok().map(|s| s.driver)
}

/// `list` — every session, newest first.
#[tauri::command(async)]
fn list() -> Result<Vec<Session>, SessionsError> {
    list_in(&machine_dir()?)
}

/// `get` — one session.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn get(id: String) -> Result<Session, SessionsError> {
    get_in(&machine_dir()?, &id)
}

/// `rename` — change a session's title.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn rename(id: String, title: String) -> Result<Session, SessionsError> {
    rename_in(&machine_dir()?, &id, &title)
}

/// `set_context` — re-file a session under another sub-department and block (overwrites; `null` clears).
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn set_context(id: String, sub: Option<String>, block: Option<String>) -> Result<Session, SessionsError> {
    set_context_in(&machine_dir()?, &id, sub.as_deref(), block.as_deref())
}

/// `remove` — forget a session (the CLI's own transcript is left alone).
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn remove(id: String) -> Result<(), SessionsError> {
    delete_in(&machine_dir()?, &id)
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("sessions")
        .invoke_handler(tauri::generate_handler![list, get, rename, set_context, remove])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
