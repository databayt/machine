//! The commands the page calls (`plugin:memory|...`). The store is blocking `SQLite` and file work, so each command
//! runs on a blocking task; a write, a forget, a pin and a reindex take the one writer lock.

use std::path::Path;

use tauri::{Runtime, ipc::Invoke};

use super::{
    MemoryError, BrainProposal, decide_with, list_with, propose_with,
    files::{now, set_front, write_atomic},
    recall::recall,
    sleep::{SleepReport, sleep_locked},
    sources::{Sources, memory_root},
    store::{Store, locked},
    types::{Candidate, Decision, MemoryRow, Recalled},
    write::write_in,
};
use crate::network::api::HttpApi;

fn api() -> Result<HttpApi, MemoryError> {
    HttpApi::from_process().map_err(MemoryError::from)
}

fn root() -> Result<std::path::PathBuf, MemoryError> {
    memory_root().ok_or(MemoryError::Invalid("this computer has no home folder"))
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, MemoryError> + Send + 'static) -> Result<T, MemoryError> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| MemoryError::Store(e.to_string()))?
}

/// A scope name the page may pass.
fn scope_ok(s: &str) -> bool {
    matches!(s, "me" | "team" | "org")
}

/// Forgets a fact written on this computer: its file and its row. Org, team and imported facts are refused.
///
/// # Errors
/// When the fact is not in this computer's own folder, or a file or the index cannot be changed.
pub(super) fn forget_in(store: &Store, me_dir: &Path, id: i64) -> Result<(), MemoryError> {
    let row = store.row(id)?.ok_or(MemoryError::Invalid("that memory is not there"))?;
    let path = row.source.as_deref().map(Path::new).filter(|p| row.scope == "me" && p.parent() == Some(me_dir));
    let Some(path) = path else { return Err(MemoryError::Invalid("only a memory written on this computer can be forgotten")) };
    match std::fs::remove_file(path) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(e.into()),
    }
    store.delete(id)
}

/// Retires a team fact: `valid_to` goes into its file (the edit syncs to everyone and can be undone by removing the
/// line) and into its row, so recall and the lists stop returning it. The file stays. The notes folder is shared, so
/// a team fact is never deleted from here.
///
/// # Errors
/// When the fact is not in the team folder, or a file or the index cannot be changed.
pub(super) fn retire_in(store: &Store, team_dir: &Path, id: i64, at: i64) -> Result<(), MemoryError> {
    let row = store.row(id)?.ok_or(MemoryError::Invalid("that memory is not there"))?;
    let path = row.source.as_deref().map(Path::new).filter(|p| row.scope == "team" && p.parent() == Some(team_dir));
    let Some(path) = path else { return Err(MemoryError::Invalid("only a team fact can be retired")) };
    let text = std::fs::read_to_string(path)?;
    write_atomic(path, &set_front(&text, "valid_to", &at.to_string()))?;
    store.close(id, at, None, None)
}

/// Forgets a fact of this computer, or retires a team fact; anything else is refused.
///
/// # Errors
/// As [`forget_in`] and [`retire_in`].
pub(super) fn forget_any(store: &Store, src: &Sources, id: i64, at: i64) -> Result<(), MemoryError> {
    let row = store.row(id)?.ok_or(MemoryError::Invalid("that memory is not there"))?;
    match (row.scope.as_str(), src.team.as_deref()) {
        ("team", Some(team)) => retire_in(store, team, id, at),
        _ => forget_in(store, &src.me, id),
    }
}

/// Pins or unpins a fact. A fact of this computer's folder keeps the pin in its file; any other keeps it in the index.
///
/// # Errors
/// When the fact is not there, or a file or the index cannot be changed.
pub(super) fn pin_in(store: &Store, me_dir: &Path, id: i64, pinned: bool) -> Result<(), MemoryError> {
    let row = store.row(id)?.ok_or(MemoryError::Invalid("that memory is not there"))?;
    if let Some(p) = row.source.as_deref().map(Path::new).filter(|p| row.scope == "me" && p.parent() == Some(me_dir)) {
        let text = std::fs::read_to_string(p)?;
        write_atomic(p, &set_front(&text, "pinned", &pinned.to_string()))?;
    }
    store.set_pinned(id, pinned)
}

/// `memory_recall` — the best facts for a query.
#[tauri::command]
async fn memory_recall(query: String, scopes: Option<Vec<String>>, dept: Option<String>, k: Option<usize>) -> Result<Vec<Recalled>, MemoryError> {
    let scopes = scopes.unwrap_or_default();
    if scopes.iter().any(|s| !scope_ok(s)) {
        return Err(MemoryError::Invalid("the scope must be me, team or org"));
    }
    let root = root()?;
    blocking(move || recall(&Store::open(&root)?, &query, &scopes, dept.as_deref(), k.unwrap_or(8), now())).await
}

/// Writes a fact to the shared team folder (`team`, the default whenever this computer has one) or, when asked for
/// `me` or when there is no team folder, to this computer. `org` is refused: the company's facts are proposed to kun.
///
/// # Errors
/// When the scope is org or unknown, the fact breaks a rule, or the team folder is not there.
pub(super) fn write_scoped(store: &Store, src: &Sources, scope: Option<&str>, c: &Candidate, at: i64) -> Result<Decision, MemoryError> {
    match scope.or(c.scope.as_deref()).map(str::trim) {
        Some("me") => write_in(store, &src.me, "me", c, at),
        None | Some("") if src.team.is_none() => write_in(store, &src.me, "me", c, at),
        None | Some("" | "team") => {
            let team = src.team.as_deref().ok_or(MemoryError::Invalid("this computer has no shared notes folder"))?;
            write_in(store, team, "team", c, at)
        }
        Some("org") => Err(MemoryError::Invalid("the company's facts are proposed to kun, not written here")),
        Some(_) => Err(MemoryError::Invalid("the scope must be me or team")),
    }
}

/// `memory_write` — remembers a fact for the team (the default), or on this computer only with `scope: "me"`. A team fact is a file in
/// the synced notes folder: the notes sync is asked to run soon, and otherwise carries it within a minute.
#[tauri::command]
async fn memory_write(candidate: Candidate, scope: Option<String>) -> Result<Decision, MemoryError> {
    let root = root()?;
    let team = scope.as_deref().or(candidate.scope.as_deref()) != Some("me");
    let done = blocking(move || locked(|| write_scoped(&Store::open(&root)?, &Sources::standard(&root), scope.as_deref(), &candidate, now()))).await?;
    if team && !matches!(done, Decision::Noop { .. }) {
        crate::notes::nudge_sync();
    }
    Ok(done)
}

/// `memory_forget` — deletes a fact written on this computer; a team fact is retired instead (its file stays,
/// marked closed, and the notes sync tells everyone).
#[tauri::command]
async fn memory_forget(id: i64) -> Result<(), MemoryError> {
    let root = root()?;
    let done = blocking(move || locked(|| forget_any(&Store::open(&root)?, &Sources::standard(&root), id, now()))).await;
    crate::notes::nudge_sync();
    done
}

/// `memory_pin` — keeps a fact in every new chat, or lets go.
#[tauri::command]
async fn memory_pin(id: i64, pinned: bool) -> Result<(), MemoryError> {
    let root = root()?;
    blocking(move || locked(|| pin_in(&Store::open(&root)?, &Sources::standard(&root).me, id, pinned))).await
}

/// `memory_list` — the open facts of one scope (all when none is given).
#[tauri::command]
async fn memory_list(scope: Option<String>) -> Result<Vec<MemoryRow>, MemoryError> {
    if scope.as_deref().is_some_and(|s| !scope_ok(s)) {
        return Err(MemoryError::Invalid("the scope must be me, team or org"));
    }
    let root = root()?;
    blocking(move || Store::open(&root)?.list(scope.as_deref(), false)).await
}

/// `memory_reindex` — rebuilds the index from the markdown files; returns how many facts it holds.
#[tauri::command]
async fn memory_reindex() -> Result<usize, MemoryError> {
    let root = root()?;
    blocking(move || locked(|| Store::open(&root)?.reindex(&Sources::standard(&root)))).await
}

/// `memory_sleep_now` — runs the tidy pass now; with `dry_run` it only reports what it would do.
#[tauri::command]
async fn memory_sleep_now(dry_run: Option<bool>) -> Result<SleepReport, MemoryError> {
    let root = root()?;
    blocking(move || sleep_locked(&root, now(), dry_run.unwrap_or(false))).await
}

/// `propose` — sends one fact to kun for the people who decide.
#[tauri::command]
async fn propose(title: String, slug: String, kind: String, body: String, department: Option<String>) -> Result<BrainProposal, MemoryError> {
    propose_with(&api()?, &title, &slug, &kind, &body, department.as_deref()).await
}

/// `list` — the proposals this person made or may decide.
#[tauri::command]
async fn list() -> Result<Vec<BrainProposal>, MemoryError> {
    list_with(&api()?).await
}

/// `decide` — accepts or rejects a proposal.
#[tauri::command]
async fn decide(id: String, decision: String, reason: Option<String>) -> Result<BrainProposal, MemoryError> {
    decide_with(&api()?, &id, &decision, reason.as_deref()).await
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![propose, list, decide, memory_recall, memory_write, memory_forget, memory_pin, memory_list, memory_reindex, memory_sleep_now]
}

#[cfg(test)]
#[path = "actions_test.rs"]
mod tests;
