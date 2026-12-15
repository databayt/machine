//! The judge's switch and thresholds. They come from the report service (`GET /v1/loop`, `config`), so every registered machine
//! judges by the same rules and one switch turns them all off. `repos` is always empty there: apps up to 0.3.18 read it and so
//! switch their judge off, and this one ignores it.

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
    /// Repos whose reports the judge finds by searching GitHub.
    pub github_repos: Vec<String>,
    /// Repos whose reports the shared report service holds: the judge reads them from the service, not by searching GitHub.
    pub service_repos: Vec<String>,
    /// Repos where a fix may be made (cloned at `~/<repo>`).
    pub fix_repos: Vec<String>,
    pub tick_minutes: u64,
    /// RFC 3339: a report created before this instant is never judged, acted on or shown. Missing or unreadable: nothing is judged.
    pub since: Option<String>,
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
            github_repos: Vec::new(),
            service_repos: Vec::new(),
            fix_repos: Vec::new(),
            tick_minutes: 10,
            since: None,
            auto_reject: false,
            auto_take: false,
            auto_support: false,
            reject_min: 9,
            take_min: 7,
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

    /// Whether the judge watches this repo, through GitHub search or through the report service.
    #[must_use]
    pub fn has_repo(&self, repo: &str) -> bool {
        self.github_repos.iter().chain(&self.service_repos).any(|r| r == repo)
    }

    #[must_use]
    pub fn has_service_repo(&self, repo: &str) -> bool {
        self.service_repos.iter().any(|r| r == repo)
    }

    /// Every repo the judge watches, once each.
    #[must_use]
    pub fn all_repos(&self) -> Vec<String> {
        let mut all = self.github_repos.clone();
        all.extend(self.service_repos.iter().filter(|r| !self.github_repos.contains(r)).cloned());
        all
    }

    /// The same config with every automatic switch off: what a pause makes of it. Judging goes on and logs as shadow.
    #[must_use]
    pub fn paused(&self) -> Self {
        Self { auto_reject: false, auto_take: false, auto_support: false, ..self.clone() }
    }

    /// The cutoff as unix seconds, when it reads.
    #[must_use]
    pub fn since_epoch(&self) -> Option<u64> {
        self.since.as_deref().and_then(parse_instant)
    }

    /// Whether a report created at this instant (RFC 3339) is on or after the cutoff. No cutoff, or a time that does not read: no.
    #[must_use]
    pub fn since_ok(&self, created: &str) -> bool {
        created_ok(self.since_epoch(), created)
    }

    fn sane(mut self) -> Option<Self> {
        // The service writes `databayt/<repo>`; the judge works with the bare name.
        for r in self.service_repos.iter_mut().chain(&mut self.github_repos) {
            if let Some((_, name)) = r.rsplit_once('/') {
                *r = name.to_owned();
            }
        }
        // A fix repo becomes a folder name: only `<repo>` or `databayt/<repo>` is taken, and a name that is not a plain name is dropped.
        for r in &mut self.fix_repos {
            if let Some(name) = r.strip_prefix("databayt/") {
                *r = name.to_owned();
            }
        }
        self.fix_repos.retain(|r| valid_name(r));
        let names = self.github_repos.iter().chain(&self.service_repos).all(|r| valid_name(r));
        let any = !self.github_repos.is_empty() || !self.service_repos.is_empty();
        (self.enabled && any && names && (self.lead.is_empty() || crate::needs::valid_login(&self.lead))).then_some(self)
    }
}

/// A repository name: letters, digits, `.`, `_`, `-`.
#[must_use]
pub fn valid_name(s: &str) -> bool {
    (1..=100).contains(&s.len()) && !s.starts_with('-') && s.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
}

pub(super) fn home() -> Option<PathBuf> {
    dirs::home_dir()
}

/// The local verdict log, one JSON line per judged issue.
#[must_use]
pub fn log_path(home: &Path) -> PathBuf {
    home.join(".claude/state/reports/judge.jsonl")
}

/// The config in the service's `config` object, when it reads and is switched on.
#[must_use]
pub fn from_value(v: &serde_json::Value) -> Option<Config> {
    serde_json::from_value::<Config>(v.clone()).ok()?.sane()
}

/// Whether `created` is at or after `since` (unix seconds). No cutoff, or a time that does not read: no.
#[must_use]
pub fn created_ok(since: Option<u64>, created: &str) -> bool {
    matches!((since, parse_instant(created)), (Some(s), Some(c)) if c >= s)
}

/// An RFC 3339 instant (`2026-12-15T10:00:00Z`, with fractions or a `+hh:mm` offset) as unix seconds.
#[must_use]
pub fn parse_instant(text: &str) -> Option<u64> {
    let text = text.trim();
    let bytes = text.as_bytes();
    if bytes.len() < 20 || bytes[4] != b'-' || bytes[7] != b'-' || !matches!(bytes[10], b'T' | b't') || bytes[13] != b':' || bytes[16] != b':' {
        return None;
    }
    let base = i64::try_from(crate::needs::epoch_of(text.get(..19)?)).ok().filter(|secs| *secs > 0)?;
    let mut rest = text.get(19..)?;
    if let Some(frac) = rest.strip_prefix('.') {
        rest = frac.trim_start_matches(|c: char| c.is_ascii_digit());
    }
    let offset = match rest {
        "Z" | "z" => 0,
        tail if tail.len() == 6 && (tail.starts_with('+') || tail.starts_with('-')) && tail.as_bytes()[3] == b':' => {
            let hours: i64 = tail.get(1..3)?.parse().ok()?;
            let mins: i64 = tail.get(4..6)?.parse().ok()?;
            (hours * 3600 + mins * 60) * if tail.starts_with('-') { -1 } else { 1 }
        }
        _ => return None,
    };
    u64::try_from(base - offset).ok()
}

#[must_use]
pub fn kun_script(rel: &str) -> Option<PathBuf> {
    home().map(|h| h.join("kun").join(rel))
}
