//! `~/.kun/machine/space/space.json`: reading it, writing it, and whether the space is on.

use std::{
    fs, io,
    path::{Path, PathBuf},
};

use super::{
    folder,
    types::{Space, SpaceError},
};
use crate::settings;

const FILE: &str = "space.json";

/// What the disk says.
#[derive(Debug, PartialEq, Eq)]
pub enum Saved {
    /// Nobody chose: the app is databayt's.
    Nothing,
    Space(Box<Space>),
    /// There is a file and it cannot be read.
    Damaged,
}

/// The space's folder under machine's own.
fn dir_in(machine: &Path) -> PathBuf {
    machine.join("space")
}

#[must_use]
pub fn read_in(machine: &Path) -> Saved {
    match fs::read_to_string(dir_in(machine).join(FILE)) {
        Ok(t) => serde_json::from_str(&t).map_or(Saved::Damaged, |s| Saved::Space(Box::new(s))),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Saved::Nothing,
        Err(_) => Saved::Damaged,
    }
}

/// The folder of the space that is on. A damaged file counts as on.
#[must_use]
pub fn root_in(machine: &Path) -> Option<PathBuf> {
    match read_in(machine) {
        Saved::Nothing => None,
        Saved::Space(s) if !s.on => None,
        Saved::Space(_) | Saved::Damaged => Some(dir_in(machine)),
    }
}

/// [`root_in`] on this computer. Read every time: another process (`Kun --mcp memory`) may have started before a change.
#[must_use]
pub fn root() -> Option<PathBuf> {
    root_in(&settings::machine_dir().ok()?)
}

/// Whether this Kun works for someone other than databayt.
#[must_use]
pub fn own() -> bool {
    root().is_some()
}

/// Checks the space, writes its folder, then the file that switches it on, and moves the chosen department with it.
///
/// # Errors
/// [`SpaceError::Invalid`] from the checks, or a file that cannot be written; then nothing is switched.
pub fn save_in(machine: &Path, home: &Path, space: Space) -> Result<Space, SpaceError> {
    let was_on = root_in(machine).is_some();
    let before = match read_in(machine) {
        Saved::Space(s) => s.before,
        Saved::Nothing | Saved::Damaged => String::new(),
    };
    let mut space = Space { before, ..space.validated(home)? };
    let dir = dir_in(machine);
    if space.on {
        folder::write(&dir, &space)?;
    }
    let chosen = settings::load_in(machine).ok();
    if space.on
        && !was_on
        && let Some(s) = &chosen
    {
        space.before.clone_from(&s.department);
    }
    fs::create_dir_all(&dir)?;
    let json = serde_json::to_string_pretty(&space).map_err(|e| SpaceError::Io(e.to_string()))?;
    folder::put(&dir.join(FILE), &json)?;
    // databayt's department means nothing in the space, nor an area in databayt.
    if space.on != was_on
        && let Some(mut s) = chosen
    {
        s.department = if space.on { String::new() } else { space.before.clone() };
        if let Err(e) = settings::save_in(machine, s) {
            tracing::warn!("the department was not moved with the space: {e}");
        }
    }
    Ok(space)
}
