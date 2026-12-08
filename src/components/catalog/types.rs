use std::{collections::BTreeMap, path::PathBuf};

use serde::{Deserialize, Serialize};
use ts_rs::TS;

/// Where an item stands on this computer.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "catalog/types.ts")]
pub enum ItemStatus {
    Installed,
    #[default]
    Available,
    Outdated,
}

/// One file of an item: its place in the kun repo, its place under `~/.claude`, its hash.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "catalog/types.ts")]
pub struct CatalogFile {
    pub path: String,
    pub target: String,
    pub sha256: String,
}

/// A registry item plus its status here. `id` is `<type>:<name>`, e.g. `skill:funnel`.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "catalog/types.ts")]
pub struct CatalogItem {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    /// Arabic title and description, when the source carries them (department packs do).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub title_ar: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub description_ar: Option<String>,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default)]
    pub dependencies: Vec<String>,
    #[serde(default)]
    pub files: Vec<CatalogFile>,
    pub version: String,
    #[serde(default)]
    pub status: ItemStatus,
    #[serde(default)]
    pub installed_version: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(super) struct Registry {
    pub(super) items: Vec<CatalogItem>,
}

/// One lockfile entry: what this item put on disk.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub(super) struct Installed {
    pub(super) version: String,
    pub(super) files: Vec<String>,
    #[serde(default)]
    pub(super) dependencies: Vec<String>,
}

#[derive(Debug, Default, Serialize, Deserialize)]
pub(super) struct Lock {
    #[serde(default)]
    pub(super) items: BTreeMap<String, Installed>,
}

/// What a unit under `~/.claude` is for this computer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "catalog/types.ts")]
pub enum EntryState {
    /// kun's, on disk, every file as the registry has it.
    Installed,
    /// kun's, on disk, but a file is missing or differs from the registry.
    Outdated,
    /// kun's, not on disk.
    Available,
    /// Moved aside by a person; waiting in the disabled store.
    Disabled,
    /// On disk and not in the registry: made by the person.
    Personal,
}

/// Whose unit it is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export, export_to = "catalog/types.ts")]
pub enum Owner {
    /// The registry lists it.
    Kun,
    /// Made by the person.
    You,
}

/// One unit of the real `~/.claude` tree, merged with the registry. `id` is `<kind>:<name>`
/// (`skill`, `agent`, `rule`, `hook`, `pack`).
#[allow(clippy::struct_excessive_bools)]
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "catalog/types.ts")]
pub struct Entry {
    pub id: String,
    /// The folder under `~/.claude`.
    #[ts(type = "\"skills\" | \"agents\" | \"rules\" | \"hooks\" | \"departments\"")]
    pub dir: String,
    pub name: String,
    pub title: String,
    pub description: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub title_ar: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub description_ar: Option<String>,
    pub state: EntryState,
    pub owner: Owner,
    /// Targets under `~/.claude`: the registry's for kun's units, what is on disk for the rest.
    pub files: Vec<String>,
    pub dependencies: Vec<String>,
    pub keywords: Vec<String>,
    /// The registry's version, or empty.
    pub version: String,
    pub can_install: bool,
    pub can_uninstall: bool,
    pub can_toggle: bool,
}

/// One disabled unit in `disabled.json`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Held {
    #[serde(default)]
    pub(super) files: Vec<String>,
    /// Seconds since the epoch, as text.
    #[serde(default)]
    pub(super) at: String,
}

/// `disabled.json`: what is moved aside, and what was removed on purpose.
#[derive(Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub(super) struct Disabled {
    #[serde(default)]
    pub(super) disabled: BTreeMap<String, Held>,
    #[serde(default)]
    pub(super) removed: Vec<String>,
}

#[derive(Debug, thiserror::Error)]
pub enum CatalogError {
    #[error("invalid item name: use lowercase letters, digits, - and :")]
    InvalidName,
    #[error("no such item: {0}")]
    UnknownItem(String),
    #[error("registry not found at {0} — run `pnpm kun:registry` in the kun checkout")]
    NoRegistry(String),
    #[error("registry is stale for {0} — run `pnpm kun:registry`")]
    Stale(String),
    #[error("refused: {0} would leave ~/.claude")]
    Unsafe(String),
    #[error("{0} is required by installed {1}")]
    InUse(String, String),
    #[error("{0} cannot be switched off and on here")]
    NotToggleable(String),
    #[error("{0} is not from kun; this app never deletes what a person made")]
    Personal(String),
    #[error("{0}")]
    Conflict(String),
    #[error("{0} is not part of this machine's profile")]
    OutsideProfile(String),
    #[error("profile: {0}")]
    Profile(String),
    #[error("{0}")]
    Io(String),
}

impl Serialize for CatalogError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

impl From<std::io::Error> for CatalogError {
    fn from(e: std::io::Error) -> Self {
        Self::Io(e.to_string())
    }
}

pub(super) type Res<T> = std::result::Result<T, CatalogError>;

/// The three folders everything happens in. Tests point them at tempdirs.
#[derive(Debug, Clone)]
pub struct Env {
    pub kun_dir: PathBuf,
    pub claude_dir: PathBuf,
    pub kun_home: PathBuf,
}

impl Env {
    /// `KUN_DIR` (default `~/kun`), `CLAUDE_DIR` (default `~/.claude`), `KUN_HOME` (default `~/.kun`).
    #[must_use]
    pub fn from_process() -> Self {
        let home = dirs::home_dir().unwrap_or_default();
        let pick = |var: &str, default: &str| {
            std::env::var_os(var).map_or_else(|| home.join(default), PathBuf::from)
        };
        Self {
            kun_dir: pick("KUN_DIR", "kun"),
            claude_dir: pick("CLAUDE_DIR", ".claude"),
            kun_home: pick("KUN_HOME", ".kun"),
        }
    }

    pub(super) fn registry_path(&self) -> PathBuf {
        self.kun_dir.join("public/r/kun/index.json")
    }

    pub(super) fn lock_path(&self) -> PathBuf {
        self.kun_home.join("machine/installed.json")
    }

    /// Where disabled units wait, mirroring their path under `~/.claude`.
    pub(super) fn store_dir(&self) -> PathBuf {
        self.kun_home.join("machine/disabled")
    }

    /// The record of what is disabled or removed on purpose; `setup.sh` reads it.
    pub(super) fn disabled_path(&self) -> PathBuf {
        self.kun_home.join("machine/disabled.json")
    }
}
