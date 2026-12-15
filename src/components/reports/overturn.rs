//! The judge stops itself when people keep undoing it: two decisions overturned within seven days pause the loop (`paused.json`,
//! by `auto`). An overturn is the board's Undo on a verdict the judge made, or a person's take or reject of a report the judge had
//! ACTED on the other way. A verdict only logged in shadow changed nothing, so overturning it does not count. The notes are lines
//! of the verdict log (append only, with a time); a Resume writes its own line and what came before it is not counted again.

use std::{collections::HashSet, path::Path};

use super::{
    log,
    state::{self, Pause},
    types::{Line, Verdict},
};

/// Distinct overturned reports that pause the judge.
pub const LIMIT: usize = 2;
/// How far back an overturn counts, in seconds.
pub const WINDOW: u64 = 7 * 86_400;
pub const WHY: &str = "A person overturned two decisions in seven days";

fn note(why: &str, repo: &str, number: u32, report_ref: Option<&str>, at: u64) -> Line {
    Line {
        number,
        repo: repo.to_owned(),
        two_b: None,
        haiku: None,
        verdict: Verdict::Hold,
        why: why.to_owned(),
        reason_en: String::new(),
        reason_ar: String::new(),
        acted: false,
        failed: false,
        at,
        report_ref: report_ref.map(str::to_owned),
        priority: None,
    }
}

/// The note of an overturned report.
#[must_use]
pub fn overturn_line(repo: &str, number: u32, report_ref: Option<&str>, at: u64) -> Line {
    note(Line::OVERTURN, repo, number, report_ref, at)
}

/// The note of a Resume.
#[must_use]
pub fn resume_line(at: u64) -> Line {
    note(Line::RESUME, "", 0, None, at)
}

/// Whether a person's `take`/`reject` overturns what the judge did: the judge's latest line was acted on (not shadow, not failed), is
/// not a hold, and says the other thing. A person's own line, and a hold (which only asks for a decision), are never overturned.
#[must_use]
pub fn is_overturn(judge: Option<&Line>, person: Verdict) -> bool {
    judge.is_some_and(|l| l.acted && !l.failed && l.why != "human" && l.verdict != Verdict::Hold && l.verdict != person)
}

/// The reports overturned in the window and since the last resume, each once.
#[must_use]
pub fn count(log: &[Line], now: u64) -> usize {
    let from = log.iter().rposition(|l| l.why == Line::RESUME).map_or(0, |i| i + 1);
    let since = now.saturating_sub(WINDOW);
    log[from..]
        .iter()
        .filter(|l| l.why == Line::OVERTURN && l.at >= since)
        .map(|l| l.report_ref.clone().unwrap_or_else(|| format!("{}#{}", l.repo, l.number)))
        .collect::<HashSet<_>>()
        .len()
}

/// Notes the overturn and, when it is the second, pauses the judge. `true` when this call paused it.
///
/// # Errors
/// Why the log or the pause file could not be written.
pub fn record(log_path: &Path, state_dir: &Path, line: &Line) -> Result<bool, String> {
    log::append(log_path, line)?;
    if state::pause_read(state_dir).is_some() || count(&log::read(log_path), line.at) < LIMIT {
        return Ok(false);
    }
    state::pause_set(state_dir, &Pause { by: "auto".into(), why: WHY.into(), at: crate::network::iso_from_unix(line.at) })?;
    Ok(true)
}

/// Resumes the judge: the note first, so the overturns so far are not counted again, then the pause file goes.
///
/// # Errors
/// Why the log or the pause file could not be written.
pub fn resume(log_path: &Path, state_dir: &Path, now: u64) -> Result<(), String> {
    log::append(log_path, &resume_line(now))?;
    state::pause_clear(state_dir)
}
