//! The public company facts read live from kun's checkout: the sprint that runs today and a department's lead. Both come
//! from files in kun's public repo, so any agent may be told, also one on a free model.

use std::{
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

use serde_json::Value;

use super::aware::{self, Aware, AwareSprint};
use crate::calendar::civil::parse_day;

/// Today in days since 1970 (UTC).
#[must_use]
pub fn today() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).ok().and_then(|d| i64::try_from(d.as_secs() / 86_400).ok()).unwrap_or(0)
}

/// The company sprint that holds day `today` in kun's `departments/sprint.json`, start and end included. An entry with a
/// `sub` is one sub-department's own sprint and never the company's (the rule of kun's `sprint.mjs`). Pure.
fn entry_on(doc: &Value, today: i64) -> Option<&Value> {
    doc["sprints"].as_array()?.iter().filter(|s| s["sub"].as_str().is_none_or(str::is_empty)).find(|s| {
        let day = |k: &str| s[k].as_str().and_then(parse_day);
        matches!((day("start"), day("end")), (Some(a), Some(b)) if (a..=b).contains(&today))
    })
}

/// [`entry_on`] as the awareness line needs it; none between sprints. Pure.
#[must_use]
pub fn sprint_on(json: &str, today: i64) -> Option<AwareSprint> {
    let doc: Value = serde_json::from_str(json).ok()?;
    let s = entry_on(&doc, today)?;
    Some(AwareSprint {
        number: u32::try_from(s["number"].as_u64()?).ok()?,
        goal: s["goal"]["en"].as_str().or_else(|| s["goal"]["ar"].as_str()).unwrap_or_default().to_owned(),
        days_left: u32::try_from(parse_day(s["end"].as_str()?)? - today).ok()?,
    })
}

/// The brief's parts every agent is told in its first message. A free model often leaves its folder's `CLAUDE.md` unread.
const FACTS: [&str; 3] = ["North Star", "Pilot", "Price"];
/// The longest fact, and the longest list of leads, in characters.
const MAX_FACT: usize = 220;
const MAX_LEADS: usize = 300;

/// The first line of each of [`FACTS`] in kun's company brief. Pure.
fn fact_lines(brief: &str) -> Vec<String> {
    let first = |name: &str| brief.split("\n## ").find_map(|p| p.strip_prefix(name)?.strip_prefix('\n')).and_then(|b| b.lines().find(|l| !l.trim().is_empty()));
    FACTS.iter().filter_map(|n| Some(format!("- {n}: {}", aware::line_text(first(n)?, MAX_FACT)?))).collect()
}

/// Every department's lead on one line, from `team.json`. Pure.
fn leads_line(team: &str) -> Option<String> {
    let doc: Value = serde_json::from_str(team).ok()?;
    let depts = doc["departments"].as_array()?.iter().filter_map(Value::as_str);
    let leads: Vec<String> = depts.filter_map(|d| Some(format!("{d}: {}", aware::leads_of(team, d, "")?))).collect();
    aware::line_text(&leads.join("; "), MAX_LEADS).map(|l| format!("- Department leads: {l}"))
}

/// What any agent is told when a chat or a tab opens: the running sprint, the lead of `dept` (`me` is never named as the
/// lead), then the company's public facts. Blocking reads.
#[must_use]
pub fn public_block(dept: &str, me: &str) -> Option<String> {
    let kun = crate::pack::kun_dir().ok()?.join("departments");
    let read = |p: &str| std::fs::read_to_string(kun.join(p)).ok();
    let sprint = read("sprint.json").and_then(|j| sprint_on(&j, today()));
    let a = Aware { dept: dept.to_owned(), sprint, ..Aware::default() };
    let head = aware::render(&aware::with_lead(a, aware::lead_from_kun(dept, me)))?;
    let facts = read("_shared/company.md").map(|b| fact_lines(&b)).unwrap_or_default();
    let leads = read("team.json").and_then(|t| leads_line(&t));
    Some(std::iter::once(head).chain(facts).chain(leads).collect::<Vec<_>>().join("\n"))
}

/// kun's company brief with the sprint of today in it. The file is compiled by hand and goes out of date when a sprint
/// ends, so its `Sprint` section is rewritten from `sprint.json` (dropped between sprints). `Why this film` repeats the old
/// goal and only the film line needs it, so it is left out. Without a readable `sprint.json` the text stays as it is. Pure.
#[must_use]
pub fn fresh_brief(text: &str, sprint_json: Option<&str>, today: i64) -> String {
    let Some(doc) = sprint_json.and_then(|j| serde_json::from_str::<Value>(j).ok()) else { return text.to_owned() };
    let line = entry_on(&doc, today).map(|s| {
        let goal = s["goal"]["en"].as_str().unwrap_or_default().split_whitespace().collect::<Vec<_>>().join(" ");
        format!("Sprint {}, {} to {}: {goal}", s["number"], s["start"].as_str().unwrap_or_default(), s["end"].as_str().unwrap_or_default())
    });
    let mut out: Vec<String> = Vec::new();
    for part in text.split("\n## ") {
        match part.split('\n').next().unwrap_or_default().trim() {
            "Why this film" => {}
            "Sprint" => out.extend(line.as_ref().map(|l| format!("Sprint\n{l}\n"))),
            _ => out.push(part.to_owned()),
        }
    }
    out.join("\n## ").trim().to_owned()
}

/// [`fresh_brief`] of kun's own files. Blocking reads.
#[must_use]
pub fn brief_of(kun: &Path, text: &str) -> String {
    fresh_brief(text, std::fs::read_to_string(kun.join("departments/sprint.json")).ok().as_deref(), today())
}

#[cfg(test)]
#[path = "company_test.rs"]
mod tests;
