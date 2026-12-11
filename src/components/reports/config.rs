//! The judge's switch and thresholds: `~/kun/.claude/reports.json`. The file exists on one computer only, so one app judges and
//! the teammates' apps never race it.

use std::path::{Path, PathBuf};

use serde::Deserialize;

pub const OWNER: &str = "databayt";
/// What the 2B must be at least this sure of to be believed when it says `feature`, `unclear` or `destructive` (no Haiku call then).
pub const LOCAL_SURE: u8 = 7;

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
#[serde(default)]
#[allow(clippy::struct_excessive_bools)] // the file's own switches: enabled and the three auto_* flags
pub struct Config {
    pub enabled: bool,
    pub repos: Vec<String>,
    pub tick_minutes: u64,
    pub auto_reject: bool,
    pub auto_take: bool,
    pub auto_support: bool,
    pub reject_min: u8,
    pub take_min: u8,
    pub support_min: u8,
    pub lead: String,
    pub never_reject_roles: Vec<String>,
    pub fence_paths: Vec<String>,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            enabled: false,
            repos: Vec::new(),
            tick_minutes: 10,
            auto_reject: false,
            auto_take: false,
            auto_support: false,
            reject_min: 9,
            take_min: 9,
            support_min: 7,
            lead: String::new(),
            never_reject_roles: Vec::new(),
            fence_paths: Vec::new(),
        }
    }
}

impl Config {
    /// Whether any verdict may change GitHub on its own. Off = shadow: the local log only.
    #[must_use]
    pub const fn live(&self) -> bool {
        self.auto_reject || self.auto_take || self.auto_support
    }

    /// The minutes between ticks, held to a sane range.
    #[must_use]
    pub fn every_minutes(&self) -> u64 {
        self.tick_minutes.clamp(1, 240)
    }

    #[must_use]
    pub fn has_repo(&self, repo: &str) -> bool {
        self.repos.iter().any(|r| r == repo)
    }

    fn sane(self) -> Option<Self> {
        let names = self.repos.iter().all(|r| valid_name(r));
        (self.enabled && !self.repos.is_empty() && names && (self.lead.is_empty() || crate::needs::valid_login(&self.lead))).then_some(self)
    }
}

/// A repository name: letters, digits, `.`, `_`, `-`.
#[must_use]
pub fn valid_name(s: &str) -> bool {
    (1..=100).contains(&s.len()) && !s.starts_with('-') && s.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
}

fn home() -> Option<PathBuf> {
    dirs::home_dir()
}

#[must_use]
pub fn config_path(home: &Path) -> PathBuf {
    home.join("kun/.claude/reports.json")
}

/// The local verdict log, one JSON line per judged issue.
#[must_use]
pub fn log_path(home: &Path) -> PathBuf {
    home.join(".claude/state/reports/judge.jsonl")
}

/// The config at `path` when it exists, parses, and is switched on; `None` otherwise (the judge is off here).
#[must_use]
pub fn load_from(path: &Path) -> Option<Config> {
    serde_json::from_str::<Config>(&std::fs::read_to_string(path).ok()?).ok()?.sane()
}

#[must_use]
pub fn load() -> Option<(Config, PathBuf)> {
    let home = home()?;
    load_from(&config_path(&home)).map(|c| (c, log_path(&home)))
}

#[must_use]
pub fn kun_script(rel: &str) -> Option<PathBuf> {
    home().map(|h| h.join("kun").join(rel))
}
