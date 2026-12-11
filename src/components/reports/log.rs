//! The local verdict log: `~/.claude/state/reports/judge.jsonl`, one JSON line per judged issue. It holds the issue's number,
//! the classes, the verdict and the reasons. The report's words are never written.

use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::Path,
};

use super::{
    config::Config,
    types::{Line, Verdict},
};

/// Every readable line; a damaged one is skipped.
#[must_use]
pub fn read(path: &Path) -> Vec<Line> {
    fs::read_to_string(path).map(|t| t.lines().filter_map(|l| serde_json::from_str(l).ok()).collect()).unwrap_or_default()
}

/// Adds one line.
///
/// # Errors
/// The reason the log could not be written.
pub fn append(path: &Path, line: &Line) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("log folder: {e}"))?;
    }
    let mut f = OpenOptions::new().create(true).append(true).open(path).map_err(|e| format!("log: {e}"))?;
    let mut text = serde_json::to_string(line).map_err(|e| format!("log: {e}"))?;
    text.push('\n');
    f.write_all(text.as_bytes()).map_err(|e| format!("log: {e}"))
}

/// Whether this verdict would change GitHub under the current switches.
#[must_use]
pub const fn on(verdict: Verdict, cfg: &Config) -> bool {
    match verdict {
        Verdict::Take => cfg.auto_take,
        Verdict::Reject => cfg.auto_reject,
        Verdict::Support => cfg.auto_support,
        Verdict::Hold => cfg.live(),
    }
}

/// Whether the log already settles this issue: it was acted on or failed, it is a hold (a person is on it), or its verdict
/// is still switched off (shadow) - so it is judged again only once that switch goes on.
#[must_use]
pub fn settled(log: &[Line], repo: &str, number: u32, cfg: &Config) -> bool {
    log.iter().filter(|l| l.number == number && l.repo == repo).any(|l| l.acted || l.failed || l.verdict == Verdict::Hold || !on(l.verdict, cfg))
}

/// The latest line for an issue.
#[must_use]
pub fn latest<'a>(log: &'a [Line], repo: &str, number: u32) -> Option<&'a Line> {
    log.iter().rev().find(|l| l.number == number && l.repo == repo)
}
