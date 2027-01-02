//! What may be put on the script's command line: short plain words, a run's id, a few page numbers.

use std::collections::BTreeMap;

use serde_json::json;

use super::types::{LoopError, Want};

const WORD_MAX: usize = 16;
const ID_MAX: usize = 96;

fn word(s: &str) -> bool {
    (1..=WORD_MAX).contains(&s.len()) && s.chars().all(|c| c.is_ascii_lowercase())
}

/// A run's id is a folder's name: digits, lowercase letters and dashes, never a path.
pub(super) fn run_id(s: &str) -> Result<&str, LoopError> {
    let ok = (1..=ID_MAX).contains(&s.len()) && s.starts_with(|c: char| c.is_ascii_digit()) && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    if ok { Ok(s) } else { Err(LoopError::Bad) }
}

/// `<verb> --line … --issue …`, without the choices that were not made.
pub(super) fn want_args(verb: &str, w: &Want) -> Result<Vec<String>, LoopError> {
    let mut a = vec![verb.to_owned()];
    let all = [("--line", Some(&w.line)), ("--issue", w.issue.as_ref()), ("--band", w.band.as_ref()), ("--hero", w.hero.as_ref()), ("--ask", w.ask.as_ref()), ("--level", w.level.as_ref())];
    for (flag, value) in all {
        let Some(v) = value.filter(|v| !v.is_empty()) else { continue };
        if !word(v) {
            return Err(LoopError::Bad);
        }
        a.extend([flag.to_owned(), v.clone()]);
    }
    Ok(a)
}

/// A person's answer: yes, or back with at least one reason (and the pages it is about).
pub(super) fn decide_args(run: &str, yes: bool, reasons: &[String], pages: &[u32]) -> Result<Vec<String>, LoopError> {
    let mut a = vec!["decide".to_owned(), run_id(run)?.to_owned()];
    if yes {
        a.push("--yes".to_owned());
        return Ok(a);
    }
    if reasons.is_empty() || !reasons.iter().all(|r| word(r)) || pages.len() > 40 {
        return Err(LoopError::Bad);
    }
    a.extend(["--back".to_owned(), reasons.join(",")]);
    if !pages.is_empty() {
        a.extend(["--pages".to_owned(), pages.iter().map(u32::to_string).collect::<Vec<_>>().join(",")]);
    }
    Ok(a)
}

const FIELDS_MAX: usize = 60;
const TEXT_MAX: usize = 4000;

/// A part of a draft as the clone names it: a word, or a word and a place in its list (`part.3`).
fn part(s: &str) -> bool {
    let (name, at) = s.split_once('.').map_or((s, None), |(n, i)| (n, Some(i)));
    word(name) && at.is_none_or(|i| (1..=2).contains(&i.len()) && i.chars().all(|c| c.is_ascii_digit()))
}

/// Words a person changed, as the script reads them on its standard input. Whether each part is one of this draft's is the clone's to say.
pub(super) fn mend_input(fields: &BTreeMap<String, String>) -> Result<String, LoopError> {
    let ok = (1..=FIELDS_MAX).contains(&fields.len()) && fields.iter().all(|(id, text)| part(id) && !text.trim().is_empty() && text.chars().count() <= TEXT_MAX);
    if ok { Ok(json!({ "fields": fields }).to_string()) } else { Err(LoopError::Bad) }
}
