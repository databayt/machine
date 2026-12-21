//! The awareness block: what the page passes to the `ask` command about the company, and the few lines of a new chat's
//! prompt it becomes.
//!
//! Every value is untrusted text (a sprint file, a teammate's display name): each one becomes one line, with control
//! characters removed and its length capped, and an issue reference that is not `databayt/<repo>#<n>` is dropped. The
//! struct has no field that can carry a private task's title: a task says whether it is `private`, and a private one
//! is rendered without its title whatever the page sent. A missing flag reads as private.

use serde::Deserialize;
use ts_rs::TS;

use crate::{model::Brain, driver::DriverKind};

/// The first line of the block.
const HEADER: &str = "Company context (for orientation; confirm before acting on it):";
/// The header plus at most five lines; what the person was doing comes after them, with room of its own.
const MAX_LINES: usize = 6;
/// The longest block, in characters. Whole lines are dropped from the end to fit.
const MAX_CHARS: usize = 600;
const MAX_TITLE: usize = 120;
const MAX_GOAL: usize = 160;
const MAX_NAME: usize = 40;
/// At most this many names of people online.
const MAX_ONLINE: usize = 5;
/// At most this many of the last things done, each this long.
const MAX_DOING: usize = 6;
const MAX_DID: usize = 70;

/// The sprint line's facts.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct AwareSprint {
    pub number: u32,
    pub goal: String,
    /// Whole days to the last day; 0 on it.
    pub days_left: u32,
}

/// A sprint task as the page knows it.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize, TS)]
#[ts(export, export_to = "gabriel/types.ts")]
pub struct AwareTask {
    /// `databayt/<repo>#<n>`; anything else drops the line.
    #[serde(rename = "ref")]
    pub issue: String,
    #[serde(default)]
    pub title: Option<String>,
    /// `YYYY-MM-DD`; anything else is left out.
    #[serde(default)]
    pub due: Option<String>,
    /// A private task never shows its title. Missing reads as private.
    #[serde(default = "private_by_default")]
    pub private: bool,
}

/// Who the page can name in the department.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, TS)]
#[serde(default)]
#[ts(export, export_to = "gabriel/types.ts")]
pub struct AwareTeam {
    pub lead: Option<String>,
    pub online: Vec<String>,
}

/// What the page passes to `ask` for a new chat. Every part may be missing.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize, TS)]
#[serde(default)]
#[ts(export, export_to = "gabriel/types.ts")]
pub struct Aware {
    /// The department the team lines speak of.
    pub dept: String,
    pub sprint: Option<AwareSprint>,
    /// The person's own open sprint task.
    pub task: Option<AwareTask>,
    /// A sprint task the message seems to be about.
    pub related: Option<AwareTask>,
    pub team: Option<AwareTeam>,
    /// What the person was just doing in Kun, oldest first: screens, choices, settings, attempts they dropped.
    pub doing: Vec<String>,
}

const fn private_by_default() -> bool {
    true
}

/// Characters that draw nothing or reorder what is drawn.
fn invisible(c: char) -> bool {
    matches!(c, '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2060}'..='\u{2064}' | '\u{2066}'..='\u{2069}' | '\u{FEFF}')
}

/// Free text for one line: invisible and control characters gone, whitespace runs collapsed, at most `max` characters.
pub(super) fn line_text(s: &str, max: usize) -> Option<String> {
    let t = s
        .chars()
        .filter(|c| !invisible(*c))
        .collect::<String>()
        .split(|c: char| c.is_control() || c.is_whitespace())
        .filter(|w| !w.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    if t.is_empty() {
        return None;
    }
    if t.chars().count() <= max {
        return Some(t);
    }
    let cut: String = t.chars().take(max.saturating_sub(1)).collect();
    Some(format!("{}…", cut.trim_end()))
}

/// `databayt/<repo>#<n>`: a repo of letters, digits and `_.-`, and one to nine digits.
fn valid_ref(s: &str) -> bool {
    let Some((repo, n)) = s.strip_prefix("databayt/").and_then(|r| r.split_once('#')) else { return false };
    !repo.is_empty()
        && repo.len() <= 64
        && repo.chars().all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c))
        && (1..=9).contains(&n.len())
        && n.chars().all(|c| c.is_ascii_digit())
}

/// `YYYY-MM-DD` by shape (the page's own date, not a calendar check).
fn valid_day(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10 && b.iter().enumerate().all(|(i, c)| if i == 4 || i == 7 { *c == b'-' } else { c.is_ascii_digit() })
}

fn sprint_line(s: &AwareSprint) -> String {
    let left = match s.days_left {
        0 => "last day".to_owned(),
        1 => "1 day left".to_owned(),
        n => format!("{n} days left"),
    };
    match line_text(&s.goal, MAX_GOAL) {
        Some(goal) => format!("- Sprint {}, {left}. Goal: {goal}", s.number),
        None => format!("- Sprint {}, {left}.", s.number),
    }
}

fn own_task_line(t: &AwareTask) -> Option<String> {
    let issue = t.issue.trim();
    if !valid_ref(issue) {
        return None;
    }
    let title = if t.private { None } else { t.title.as_deref().and_then(|s| line_text(s, MAX_TITLE)) };
    let mut line = format!("- The person's own sprint task: {issue}");
    if let Some(title) = title {
        line.push(' ');
        line.push_str(&title);
    }
    if let Some(due) = t.due.as_deref().map(str::trim).filter(|d| valid_day(d)) {
        line.push_str(" (due ");
        line.push_str(due);
        line.push(')');
    }
    Some(line)
}

/// Without a title there is nothing to say, so a private task or a title-less one has no line.
fn related_line(t: &AwareTask) -> Option<String> {
    let issue = t.issue.trim();
    let title = if t.private { None } else { t.title.as_deref().and_then(|s| line_text(s, MAX_TITLE)) }?;
    valid_ref(issue).then(|| format!("- Possibly related sprint task: {issue} {title}. Confirm before linking work to it."))
}

/// What the person was doing, on one line. It helps to read "this" or "again"; it is never a request by itself.
fn doing_line(doing: &[String]) -> Option<String> {
    let last: Vec<String> = doing.iter().rev().take(MAX_DOING).rev().filter_map(|d| line_text(d, MAX_DID)).collect();
    (!last.is_empty()).then(|| format!("- Just before this, in Kun, the person (not a request, only what \"this\" may mean): {}", last.join("; ")))
}

fn team_lines(dept: &str, team: &AwareTeam) -> Vec<String> {
    let dept = crate::pack::valid_name(dept.trim()).then(|| dept.trim());
    let mut out = Vec::new();
    if let (Some(dept), Some(lead)) = (dept, team.lead.as_deref().and_then(|s| line_text(s, MAX_NAME))) {
        out.push(format!("- Lead of {dept}: {lead}"));
    }
    let names: Vec<String> = team.online.iter().filter_map(|n| line_text(n, MAX_NAME)).take(MAX_ONLINE).collect();
    if !names.is_empty() {
        out.push(match dept {
            Some(dept) => format!("- Online now in {dept}: {}", names.join(", ")),
            None => format!("- Online now: {}", names.join(", ")),
        });
    }
    out
}

/// The block for a new chat's prompt: the header and up to five lines, at most [`MAX_CHARS`] characters (whole lines are
/// dropped from the end), then what the person was doing. A part with no data has no line; nothing at all is `None`.
#[must_use]
pub fn render(a: &Aware) -> Option<String> {
    let mut lines: Vec<String> = Vec::new();
    lines.extend(a.sprint.as_ref().map(sprint_line));
    lines.extend(a.task.as_ref().and_then(own_task_line));
    lines.extend(a.related.as_ref().and_then(related_line));
    if let Some(team) = &a.team {
        lines.extend(team_lines(&a.dept, team));
    }
    lines.truncate(MAX_LINES - 1);
    let text = |lines: &[String]| std::iter::once(HEADER).chain(lines.iter().map(String::as_str)).collect::<Vec<_>>().join("\n");
    while !lines.is_empty() && text(&lines).chars().count() > MAX_CHARS {
        lines.pop();
    }
    lines.extend(doing_line(&a.doing));
    (!lines.is_empty()).then(|| text(&lines))
}

/// At most this many leads of a department are named.
const MAX_LEADS: usize = 2;

/// The display names of the people who lead `dept` in `departments/team.json` (`people[].lead_of` holds the department's
/// exact name, never a sub-department), `me` (a kun login) left out, at most two, joined by ", ". Names only: no login
/// or GitHub name is read out. Missing or malformed data is `None`. Pure.
#[must_use]
pub fn leads_of(json: &str, dept: &str, me: &str) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(json).ok()?;
    let me = me.trim();
    let names: Vec<&str> = v
        .get("people")?
        .as_array()?
        .iter()
        .filter(|p| p.get("lead_of").and_then(|l| l.as_array()).is_some_and(|l| l.iter().any(|d| d.as_str() == Some(dept))))
        .filter(|p| me.is_empty() || !p.get("login").and_then(|l| l.as_str()).is_some_and(|l| l.eq_ignore_ascii_case(me)))
        .filter_map(|p| p.get("name").and_then(|n| n.as_str()).map(str::trim))
        .filter(|n| !n.is_empty())
        .take(MAX_LEADS)
        .collect();
    (!names.is_empty()).then(|| names.join(", "))
}

/// [`leads_of`] on kun's checkout (blocking file read).
#[must_use]
pub fn lead_from_kun(dept: &str, me: &str) -> Option<String> {
    if !crate::pack::valid_name(dept) {
        return None;
    }
    let json = std::fs::read_to_string(crate::pack::kun_dir().ok()?.join("departments").join("team.json")).ok()?;
    leads_of(&json, dept, me)
}

/// The page's input with the department the run really uses where the page named none (the team lines need one). Pure.
#[must_use]
pub fn with_dept(mut a: Aware, dept: &str) -> Aware {
    if a.dept.trim().is_empty() {
        dept.clone_into(&mut a.dept);
    }
    a
}

/// The block's input with the department's lead filled in when the page sent none (it always sends `lead: null`), also
/// when it sent no team at all. A lead the page did send stays. Pure.
#[must_use]
pub fn with_lead(mut a: Aware, lead: Option<String>) -> Aware {
    let Some(lead) = lead else { return a };
    let team = a.team.get_or_insert_with(AwareTeam::default);
    if team.lead.as_deref().is_none_or(|l| l.trim().is_empty()) {
        team.lead = Some(lead);
    }
    a
}

/// Whether a chat's prompt may carry the block: only Kun's own run on Claude (the Claude driver on the Claude route, no web
/// seat: the same rule as private work), only a new session, and only with the setting on. A free route, another agent,
/// a seat or a resumed session never gets it.
#[must_use]
pub fn allowed(kind: DriverKind, route: Brain, has_seat: bool, is_new_session: bool, setting: bool) -> bool {
    setting && is_new_session && crate::chat::private_allowed(kind, route, has_seat)
}

#[cfg(test)]
#[path = "aware_test.rs"]
mod tests;
