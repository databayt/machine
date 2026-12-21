use std::path::Path;

use super::{
    storage::{locked, machine_dir, read},
    types::{Session, SessionsError},
};
use crate::driver::DriverKind;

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

/// Whether a later turn of the session stays Claude Code's own. A session with no record began in a terminal, so it does.
#[must_use]
pub fn is_plain_in(dir: &Path, id: &str) -> bool {
    match get_in(dir, id) {
        Ok(s) => s.plain,
        Err(SessionsError::NotFound) => true,
        Err(_) => false,
    }
}

/// [`is_plain_in`] on the app's own folder.
#[must_use]
pub fn is_plain(id: &str) -> bool {
    machine_dir().is_ok_and(|d| is_plain_in(&d, id))
}

/// [`is_private_in`] on the app's own folder.
#[must_use]
pub fn is_private(id: &str) -> bool {
    machine_dir().is_ok_and(|d| is_private_in(&d, id))
}

/// The agent a recorded session was started on; `None` when the app has no record of it.
#[must_use]
pub fn driver_of(id: &str) -> Option<DriverKind> {
    get_in(&machine_dir().ok()?, id).ok().map(|s| s.driver)
}
