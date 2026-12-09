use std::{fs, path::{Path, PathBuf}};

use serde_json::Value;

use super::{
    config::{CLOSERS, JOBS, LANES, MARKS, MAX_NOTE, STAGES},
    keywords::derive_keywords,
    parse::bad,
    queries::draft_in,
    types::SupportError,
};

// ---------------------------------------------------------------------------------------------
// Arguments: every name checked before it becomes an argument
// ---------------------------------------------------------------------------------------------

/// A case or knowledge-entry id: ASCII letters, digits, `.` `_` `-`, 1 to 80 characters, never starting with `-` or `.`.
#[must_use]
pub fn valid_id(s: &str) -> bool {
    (1..=80).contains(&s.len())
        && s.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
        && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        && !s.contains("..")
}

/// `loop.mjs pin <stage> <lane|clear>` (the closed stage `done` cannot be pinned).
///
/// # Errors
/// On a stage or lane that is not in the fixed lists.
pub fn pin_args(stage: &str, lane: &str) -> Result<Vec<String>, SupportError> {
    if stage == "done" || !STAGES.contains(&stage) {
        return Err(SupportError::Bad(format!("unknown stage `{stage}`")));
    }
    if lane != "clear" && !LANES.contains(&lane) {
        return Err(SupportError::Bad(format!("unknown lane `{lane}`")));
    }
    Ok(vec!["pin".to_owned(), stage.to_owned(), lane.to_owned()])
}

/// `loop.mjs send <caseId>`.
///
/// # Errors
/// On an id that is not a case id.
pub fn send_args(case_id: &str) -> Result<Vec<String>, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("case id is invalid"));
    }
    Ok(vec!["send".to_owned(), case_id.to_owned()])
}

/// `kb.mjs retire <id> --apply`.
///
/// # Errors
/// On an id that is not a knowledge-entry id.
pub fn retire_args(id: &str) -> Result<Vec<String>, SupportError> {
    if !valid_id(id) {
        return Err(bad("entry id is invalid"));
    }
    Ok(vec!["retire".to_owned(), id.to_owned(), "--apply".to_owned()])
}

/// `loop.mjs pull` — the cases from GitHub into `cases.json`.
#[must_use]
pub fn pull_args() -> Vec<String> {
    vec!["pull".to_owned()]
}

/// `loop.mjs scorecard`.
#[must_use]
pub fn scorecard_args() -> Vec<String> {
    vec!["scorecard".to_owned()]
}

/// `loop.mjs close <caseId> <ali|ali+agent|abdout> [--note <text>]`.
///
/// # Errors
/// On an id that is not a case id, a closer outside [`CLOSERS`], or a note that is too long or has control characters.
pub fn close_args(case_id: &str, by: &str, note: Option<&str>) -> Result<Vec<String>, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("case id is invalid"));
    }
    if !CLOSERS.contains(&by) {
        return Err(SupportError::Bad(format!("unknown closer `{by}`")));
    }
    let mut args = vec!["close".to_owned(), case_id.to_owned(), by.to_owned()];
    if let Some(n) = note.map(str::trim).filter(|n| !n.is_empty()) {
        if n.chars().count() > MAX_NOTE || n.chars().any(|c| c.is_control() && c != '\n') {
            return Err(bad("the note is too long or has control characters"));
        }
        args.push("--note".to_owned());
        args.push(n.to_owned());
    }
    Ok(args)
}

/// `loop.mjs mark <caseId> <up|down>`.
///
/// # Errors
/// On an id that is not a case id or a mark outside [`MARKS`].
pub fn mark_args(case_id: &str, mark: &str) -> Result<Vec<String>, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("case id is invalid"));
    }
    if !MARKS.contains(&mark) {
        return Err(SupportError::Bad(format!("unknown mark `{mark}`")));
    }
    Ok(vec!["mark".to_owned(), case_id.to_owned(), mark.to_owned()])
}

/// `loop.mjs kbdraft <caseId> --file <path>`; the file must be under `<home>/.cache/support` ([`draft_in`]).
///
/// # Errors
/// On an id that is not a case id or a file outside the support cache.
pub fn kbdraft_args(case_id: &str, file: &Path, home: &Path) -> Result<Vec<String>, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("case id is invalid"));
    }
    let real = draft_in(&file.display().to_string(), home)?;
    Ok(vec!["kbdraft".to_owned(), case_id.to_owned(), "--file".to_owned(), real.display().to_string()])
}

/// The knowledge entry a person writes for a closed case, checked and shaped like the loop's own drafts. With no keywords
/// typed they come from the symptom's words.
///
/// # Errors
/// On an empty or too long field, a slug that is not plain, or keywords outside 1 to 8 phrases of at most 60 characters.
pub fn kb_input(symptom: &str, keywords: &[String], answer_ar: &str, answer_en: &str, guide_slug: &str) -> Result<Value, SupportError> {
    let (symptom, answer_ar, answer_en) = (symptom.trim(), answer_ar.trim(), answer_en.trim());
    // No keywords typed: the symptom's own words.
    let derived = if keywords.iter().all(|k| k.trim().is_empty()) { derive_keywords(symptom) } else { Vec::new() };
    let keywords: Vec<&str> = if derived.is_empty() { keywords.iter().map(|k| k.trim()).filter(|k| !k.is_empty()).collect() } else { derived.iter().map(String::as_str).collect() };
    let within = |s: &str, max: usize| !s.is_empty() && s.chars().count() <= max && !s.chars().any(|c| c.is_control() && c != '\n');
    if !within(symptom, 200) {
        return Err(bad("the symptom is empty or longer than 200 characters"));
    }
    if !within(answer_ar, 500) || !within(answer_en, 500) {
        return Err(bad("each answer must be filled and at most 500 characters"));
    }
    if !(1..=8).contains(&keywords.len()) || !keywords.iter().all(|k| within(k, 60)) {
        return Err(bad("give 1 to 8 keywords of at most 60 characters"));
    }
    if !valid_id(guide_slug) {
        return Err(bad("the guide slug is invalid"));
    }
    Ok(serde_json::json!({
        "symptom": symptom,
        "keywords": keywords,
        "answerAr": answer_ar,
        "answerEn": answer_en,
        "guideSlug": guide_slug,
    }))
}

/// Where a case's knowledge input is written: `<home>/.cache/support/kb-input/<caseId>.json` (the folder is made).
///
/// # Errors
/// On an id that is not a case id or a folder that cannot be made.
pub fn kb_input_path(home: &Path, case_id: &str) -> Result<PathBuf, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("case id is invalid"));
    }
    let dir = home.join(".cache/support/kb-input");
    fs::create_dir_all(&dir).map_err(|e| SupportError::Run(format!("could not make the folder: {e}")))?;
    Ok(dir.join(format!("{case_id}.json")))
}

/// The ledger name and the `loop.mjs` subcommand of a job (`support:sla` runs `loop.mjs sla`).
///
/// # Errors
/// On a job that is not one of [`JOBS`].
pub fn job_args(job: &str) -> Result<(String, Vec<String>), SupportError> {
    if !JOBS.contains(&job) {
        return Err(SupportError::Bad(format!("unknown job `{job}`")));
    }
    Ok((format!("support:{job}"), vec![job.to_owned()]))
}

/// Only an issue or page on the databayt GitHub opens from here.
#[must_use]
pub fn valid_issue_url(url: &str) -> bool {
    url.starts_with("https://github.com/databayt/") && url.len() <= 200 && !url.chars().any(|c| c.is_control() || c == ' ')
}
