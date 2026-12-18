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

/// The running sprint and the lead of `dept`, as a chat's awareness block; `me` is never named as the lead. Blocking reads.
#[must_use]
pub fn public_block(dept: &str, me: &str) -> Option<String> {
    let sprint = std::fs::read_to_string(crate::pack::kun_dir().ok()?.join("departments/sprint.json")).ok().and_then(|j| sprint_on(&j, today()));
    let a = Aware { dept: dept.to_owned(), sprint, ..Aware::default() };
    aware::render(&aware::with_lead(a, aware::lead_from_kun(dept, me)))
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
