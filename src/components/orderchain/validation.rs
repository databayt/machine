//! What may be put on the script's command line: short plain words, a run's id, a few page numbers.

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
