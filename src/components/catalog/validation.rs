use std::{
    collections::BTreeSet,
    fmt::Write as _,
    fs,
    path::{Component, Path, PathBuf},
};

use sha2::{Digest, Sha256};

use super::{storage::registry_or_empty, types::{CatalogError, Env, Res}};

/// The kinds of unit the tree shows (the registry's `machine` items are not among them).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Kind {
    Skill,
    Agent,
    Rule,
    Hook,
    Pack,
}

impl Kind {
    pub(super) const ALL: [Self; 5] = [Self::Skill, Self::Agent, Self::Rule, Self::Hook, Self::Pack];

    pub(super) fn prefix(self) -> &'static str {
        match self {
            Self::Skill => "skill",
            Self::Agent => "agent",
            Self::Rule => "rule",
            Self::Hook => "hook",
            Self::Pack => "pack",
        }
    }

    pub(super) fn dir(self) -> &'static str {
        match self {
            Self::Skill => "skills",
            Self::Agent => "agents",
            Self::Rule => "rules",
            Self::Hook => "hooks",
            Self::Pack => "departments",
        }
    }

    /// The path under `~/.claude` that moves as one: a folder or a single file.
    pub(super) fn unit(self, name: &str) -> String {
        match self {
            Self::Skill | Self::Pack => format!("{}/{name}", self.dir()),
            Self::Agent | Self::Rule => format!("{}/{name}.md", self.dir()),
            Self::Hook => format!("{}/{name}.sh", self.dir()),
        }
    }

    /// Hooks are wired from `settings.json` (a missing file errors on every event) and packs are
    /// many files: only skills, agents and rules switch off and on.
    pub(super) fn toggleable(self) -> bool {
        matches!(self, Self::Skill | Self::Agent | Self::Rule)
    }
}

/// `skill:funnel` into its kind and name.
pub(super) fn parse_id(id: &str) -> Option<(Kind, &str)> {
    let (prefix, name) = id.split_once(':')?;
    if name.is_empty() {
        return None;
    }
    Kind::ALL
        .into_iter()
        .find(|k| k.prefix() == prefix)
        .map(|k| (k, name))
}

pub(super) fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .fold(String::new(), |mut s, b| {
            let _ = write!(s, "{b:02x}");
            s
        })
}

/// Item names are ids in IPC and the lockfile: `[a-z0-9-:]`, never empty.
pub(super) fn validate_name(name: &str) -> Res<()> {
    let ok = !name.is_empty()
        && name.len() <= 80
        && name
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == ':');
    if ok {
        Ok(())
    } else {
        Err(CatalogError::InvalidName)
    }
}

/// A relative path made only of plain components: no `..`, no root, no prefix.
pub(super) fn safe_rel(p: &str) -> Res<PathBuf> {
    let path = Path::new(p);
    let plain = path.components().count() > 0
        && path.components().all(|c| matches!(c, Component::Normal(_)));
    if plain {
        Ok(path.to_path_buf())
    } else {
        Err(CatalogError::Unsafe(p.to_string()))
    }
}

/// The destination, after resolving symlinks in its existing ancestors, must stay inside `root`.
pub(super) fn ensure_within(root: &Path, dest: &Path) -> Res<()> {
    fs::create_dir_all(root)?;
    let root = root.canonicalize()?;
    let mut probe = dest;
    let existing = loop {
        if probe.exists() {
            break probe;
        }
        match probe.parent() {
            Some(p) => probe = p,
            None => return Err(CatalogError::Unsafe(dest.display().to_string())),
        }
    };
    if existing.canonicalize()?.starts_with(&root) {
        Ok(())
    } else {
        Err(CatalogError::Unsafe(dest.display().to_string()))
    }
}

/// Refuses a registry-backed `id` the profile does not list; a unit the person made is never
/// outside the profile.
pub(super) fn check_scope(env: &Env, id: &str, allowed: Option<&BTreeSet<String>>) -> Res<()> {
    let Some(allowed) = allowed else {
        return Ok(());
    };
    if allowed.contains(id) || !registry_or_empty(env)?.iter().any(|i| i.id == id) {
        return Ok(());
    }
    Err(CatalogError::OutsideProfile(id.to_owned()))
}
