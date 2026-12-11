//! The reports a person must decide, as rows of the Needs screen.

use super::{
    config::{self, Config},
    github::open_reports,
    log,
    parse::{parse, path_of},
    types::{Issue, Line, Verdict},
};
use crate::needs::Need;

/// Labels that say a report is already decided.
const DECIDED: [&str; 4] = ["accepted", "auto-rejected", "auto-taken", "support"];
const DETAIL_MAX: usize = 240;

/// Whether this open report waits for a person: the judge's hold label, or (before it labels anything) a hold in the local log.
#[must_use]
pub fn is_held(issue: &Issue, line: Option<&Line>) -> bool {
    if DECIDED.iter().any(|l| issue.has(l)) || line.is_some_and(|l| l.acted && l.verdict != Verdict::Hold) {
        return false;
    }
    (issue.has("needs-human") && issue.has("judged")) || line.is_some_and(|l| l.verdict == Verdict::Hold && !l.acted)
}

fn one_line(s: &str, max: usize) -> String {
    let flat = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() <= max { flat } else { format!("{}…", flat.chars().take(max - 1).collect::<String>()) }
}

/// The Needs row of a held report.
#[must_use]
pub fn row_of(issue: &Issue, line: Option<&Line>) -> Need {
    let p = parse(&issue.body);
    let score = line.and_then(|l| l.haiku.as_ref().or(l.two_b.as_ref())).map(|a| u32::from(a.confidence));
    Need {
        id: format!("report:{}#{}", issue.repo, issue.number),
        kind: "report-hold".into(),
        title: issue.title.clone(),
        source: format!("{}#{}", issue.repo, issue.number),
        at: crate::needs::epoch_of(&issue.updated_at),
        url: Some(issue.url.clone()).filter(|u| u.starts_with("https://github.com/")),
        detail: Some(one_line(&p.description, DETAIL_MAX)).filter(|d| !d.is_empty()),
        page: p.page.as_deref().and_then(path_of),
        role: p.role,
        score,
        reason: line.map(|l| l.reason_en.clone()).filter(|r| !r.is_empty()),
        reason_ar: line.map(|l| l.reason_ar.clone()).filter(|r| !r.is_empty()),
        ..Need::default()
    }
}

/// The held rows among `issues`.
#[must_use]
pub fn rows(issues: &[Issue], log: &[Line], _cfg: &Config) -> Vec<Need> {
    issues.iter().filter_map(|i| {
        let line = log::latest(log, &i.repo, i.number);
        is_held(i, line).then(|| row_of(i, line))
    }).collect()
}

/// The reports held for this person. Empty (not an error) when the judge is off on this computer.
///
/// # Errors
/// When no repo could be read.
pub async fn held() -> Result<Vec<Need>, String> {
    let Some((cfg, log_path)) = config::load() else { return Ok(Vec::new()) };
    let (issues, errors) = open_reports(&cfg.repos).await;
    if issues.is_empty() && !errors.is_empty() {
        return Err(errors.join("; "));
    }
    Ok(rows(&issues, &log::read(&log_path), &cfg))
}
