use std::path::Path;

use tauri::{Runtime, ipc::Invoke};

use super::{
    queries::{get_in, list_in},
    storage::{locked, machine_dir, now, read, write},
    types::{Session, SessionsError},
    validation::{clean_keyword, clean_task, clean_title, valid_id},
};
use crate::driver::DriverKind;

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
                cited: false,
                plain: false,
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
    mark_in(dir, id, |s| &mut s.private)
}

/// Marks that a client's record is in the chat itself.
///
/// # Errors
/// On a bad id, an unknown id, or a file failure.
pub fn mark_cited_in(dir: &Path, id: &str) -> Result<(), SessionsError> {
    mark_in(dir, id, |s| &mut s.cited)
}

/// [`mark_cited_in`] on the app's own folder.
///
/// # Errors
/// See [`mark_cited_in`].
pub fn mark_cited(id: &str) -> Result<(), SessionsError> {
    mark_cited_in(&machine_dir()?, id)
}

/// Marks the session as Claude Code's own: a later turn of it never becomes a department lead's.
///
/// # Errors
/// On a bad id, an unknown id, or a file failure.
pub fn mark_plain_in(dir: &Path, id: &str) -> Result<(), SessionsError> {
    mark_in(dir, id, |s| &mut s.plain)
}

/// [`mark_plain_in`] on the app's own folder.
///
/// # Errors
/// See [`mark_plain_in`].
pub fn mark_plain(id: &str) -> Result<(), SessionsError> {
    mark_plain_in(&machine_dir()?, id)
}

fn mark_in(dir: &Path, id: &str, flag: impl Fn(&mut Session) -> &mut bool) -> Result<(), SessionsError> {
    if !valid_id(id) {
        return Err(SessionsError::BadId);
    }
    locked(|| {
        let mut all = read(dir)?;
        let s = all.iter_mut().find(|s| s.id == id).ok_or(SessionsError::NotFound)?;
        if !std::mem::replace(flag(s), true) {
            write(dir, all)?;
        }
        Ok(())
    })
}

/// [`mark_private_in`] on the app's own folder.
///
/// # Errors
/// See [`mark_private_in`].
pub fn mark_private(id: &str) -> Result<(), SessionsError> {
    mark_private_in(&machine_dir()?, id)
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

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![list, get, rename, set_context, remove]
}
