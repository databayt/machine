//! The repo a run is limited to and the blocks kun's index lists for it.

use std::path::Path;

use crate::{
    pack,
    profile,
};

use super::repo_menu;
use super::types::{BlockEntry, ChatError};

/// The repo a run is limited to. It must be one the profile lists (or the machine has engine access),
/// be on the repo menu ([`repo_menu::REPOS`]) and be cloned under `root`.
pub(crate) fn validate_repo(repo: Option<&str>, root: &Path, profile: &profile::MachineProfile) -> Result<Option<String>, ChatError> {
    let Some(repo) = repo.filter(|r| !r.is_empty()) else {
        return Ok(None);
    };
    if repo_menu::on_menu(repo) && !profile::repo_allowed(profile, repo) {
        return Err(ChatError::RepoNotAllowed(repo.to_owned()));
    }
    if repo_menu::on_menu(repo) && pack::valid_name(repo) && root.join(repo).is_dir() {
        Ok(Some(repo.to_owned()))
    } else {
        Err(ChatError::BadRepo)
    }
}

/// [`validate_repo`], but a repo the person may use whose folder is not on this computer costs the run that folder, not the
/// message: the second value names it.
pub(super) fn repo_or_absent(repo: Option<&str>, root: &Path, profile: &profile::MachineProfile) -> Result<(Option<String>, Option<String>), ChatError> {
    match (validate_repo(repo, root, profile), repo) {
        (Err(ChatError::BadRepo), Some(name)) if repo_menu::on_menu(name) => Ok((None, Some(name.to_owned()))),
        (found, _) => Ok((found?, None)),
    }
}

/// The blocks of `repo` in kun's index (`{"blocks": {"<repo>": {"<block>": {"path": ..}}}}`), sorted by
/// name. Anything missing or malformed yields an empty list. Pure.
pub(super) fn blocks_from_index(json: &str, repo: &str) -> Vec<BlockEntry> {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(json) else {
        return Vec::new();
    };
    let Some(blocks) = v["blocks"][repo].as_object() else {
        return Vec::new();
    };
    let mut out: Vec<BlockEntry> = blocks
        .iter()
        .map(|(name, b)| BlockEntry { name: name.clone(), path: b["path"].as_str().unwrap_or_default().to_owned() })
        .collect();
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

/// [`blocks_from_index`] on this computer's `~/.claude/kun-index.json`.
pub(super) fn blocks_here(repo: &str) -> Vec<BlockEntry> {
    dirs::home_dir()
        .and_then(|h| std::fs::read_to_string(h.join(".claude/kun-index.json")).ok())
        .map(|json| blocks_from_index(&json, repo))
        .unwrap_or_default()
}

/// The index's path for one block of `repo`, when it has one.
pub(super) fn block_path_here(repo: &str, block: &str) -> Option<String> {
    blocks_here(repo).into_iter().find(|b| b.name == block).map(|b| b.path).filter(|p| !p.is_empty())
}
