//! Where an MCP write lands: `/memories/me/` (this computer) or `/memories/team/` (the shared notes folder's
//! `memory/`), with the checks the team folder adds because its files travel to every teammate through the notes sync.

use std::path::{Path, PathBuf};

use super::{
    MemoryError,
    mcp_path::{Root, Target, inside, parse},
    sources::{Sources, TEAM_FOLDER},
    store::Store,
    types::MemoryRow,
};
use crate::notes::store::{check_path, is_conflict};

/// A file an edit may change.
pub(super) struct Spot {
    pub(super) file: PathBuf,
    pub(super) name: String,
    /// The folder the file sits in.
    pub(super) dir: PathBuf,
    /// `me` or `team`: the scope of its row.
    pub(super) scope: &'static str,
}

/// A plain `.md` file of `me` or `team` that may be changed: not the index, not a conflict copy, and for `team` a
/// name the notes path rule allows.
pub(super) fn spot(src: &Sources, path: &str, must_exist: bool) -> Result<Spot, String> {
    let Target::File { root, name, .. } = parse(path)? else { return Err("that is a folder, not a file".to_owned()) };
    let (dir, scope) = match root {
        Root::Me => (src.me.clone(), "me"),
        Root::Team => (src.team.clone().ok_or_else(|| "/memories/team is not on this computer".to_owned())?, "team"),
        other => return Err(format!("/memories/{} is read only: only /memories/me/ and /memories/team/ can be changed", other.name())),
    };
    if name.eq_ignore_ascii_case("MEMORY.md") {
        return Err("MEMORY.md is the index the sleep pass writes; it cannot be changed here".to_owned());
    }
    if scope == "team" && (is_conflict(&name) || check_path(&format!("{TEAM_FOLDER}/{name}")).is_err()) {
        return Err("that file name is not allowed in the shared team folder".to_owned());
    }
    let file = dir.join(&name);
    if must_exist && !inside(&dir, &file) {
        return Err(format!("{path} does not exist"));
    }
    Ok(Spot { file, name, dir, scope })
}

/// The open row of `scope` whose file is `file`.
pub(super) fn find(store: &Store, scope: &str, file: &Path) -> Result<Option<MemoryRow>, MemoryError> {
    let want = file.display().to_string();
    Ok(store.list(Some(scope), false)?.into_iter().find(|r| r.source.as_deref() == Some(want.as_str())))
}
