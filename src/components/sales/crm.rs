//! sales — the CRM board and the team's jobs, as data. kun holds the one implementation of the rules (which stages a sub
//! shows, which move needs a yes, how a duplicate is found); this file only checks what the app sends and reads what kun
//! answers: every list is lenient (a missing or odd field is empty, never a panic) and no phone or email is ever a field here.
//! The calls themselves are in `remote.rs`, so the owner's Mac and a teammate's laptop run the same code.

use super::{MAX_NOTE, SalesError, parse::bad, valid_company_id};

pub use super::crm_types::{
    Change, CrmAdded, CrmChanged, CrmList, CrmMatch, CrmMember, CrmRecord, CrmStage, JobRequest,
    TeamJob, TeamJobLog, TeamJobs, Why,
};
pub use super::crm_parse::{parse_added, parse_changed, parse_list, parse_team_jobs};

/// The products a CRM board can show (the caller also needs the repo in its profile; kun checks that).
pub const REPOS: [&str; 3] = ["hogwarts", "mkan", "kun"];

/// The subs of Sales: Leads, Deals, Payments.
pub const SUBS: [&str; 3] = ["leads", "deals", "payments"];

/// What a person may ask of a team job.
pub const VERBS: [&str; 3] = ["run", "pause", "resume"];

const MAX_NAME: usize = 120;

const MAX_CITY: usize = 60;

const MAX_QUERY: usize = 80;

const MAX_KEY: usize = 80;

const MAX_STAGE: usize = 32;

const PHONE_DIGITS: std::ops::RangeInclusive<usize> = 8..=15;

const MAX_PHONE: usize = 32;

fn plain(s: &str) -> bool {
    !s.chars().any(char::is_control)
}

/// # Errors
/// When the repo or the sub is not one of the known names.
pub fn check_scope(repo: &str, sub: &str) -> Result<(), SalesError> {
    if !REPOS.contains(&repo) {
        return Err(bad("not a product"));
    }
    if !SUBS.contains(&sub) {
        return Err(bad("not a sales area"));
    }
    Ok(())
}

/// # Errors
/// When the id is not a record id (a UUID).
pub fn check_id(id: &str) -> Result<(), SalesError> {
    if valid_company_id(id) { Ok(()) } else { Err(bad("not a record id")) }
}

/// A search text: trimmed, at most [`MAX_QUERY`] characters, no control characters; none is the empty search.
///
/// # Errors
/// When it is too long or holds a control character.
pub fn clean_query(q: Option<&str>) -> Result<String, SalesError> {
    let q = q.map_or("", str::trim);
    if q.chars().count() > MAX_QUERY || !plain(q) {
        return Err(bad("that search is not acceptable"));
    }
    Ok(q.to_owned())
}

/// A name for a new record.
///
/// # Errors
/// When it is blank, too long or holds a control character.
pub fn clean_name(name: &str) -> Result<String, SalesError> {
    let n = name.trim();
    if n.is_empty() || n.chars().count() > MAX_NAME || !plain(n) {
        return Err(bad("the name is blank or too long"));
    }
    Ok(n.to_owned())
}

/// A city, optional: blank is none.
///
/// # Errors
/// When it is too long or holds a control character.
pub fn clean_city(city: Option<&str>) -> Result<Option<String>, SalesError> {
    let c = city.map_or("", str::trim);
    if c.chars().count() > MAX_CITY || !plain(c) {
        return Err(bad("the city is too long"));
    }
    Ok((!c.is_empty()).then(|| c.to_owned()))
}

/// A phone as typed, optional: blank is none. kun takes international numbers only (`+249…` or `00249…`; a local `09…` is a 400),
/// so it is checked here and sent as `+<digits>`: 8 to 15 digits, the first not 0. The error never repeats the number.
///
/// # Errors
/// When it is not an international phone number.
pub fn clean_phone(phone: Option<&str>) -> Result<Option<String>, SalesError> {
    let p = phone.map_or("", str::trim);
    if p.is_empty() {
        return Ok(None);
    }
    let shape = p.len() <= MAX_PHONE && p.chars().enumerate().all(|(i, c)| c.is_ascii_digit() || matches!(c, ' ' | '-' | '.' | '(' | ')') || (c == '+' && i == 0));
    let digits: String = p.chars().filter(char::is_ascii_digit).collect();
    let national = if p.starts_with('+') { Some(digits.as_str()) } else { digits.strip_prefix("00") };
    match national {
        Some(n) if shape && PHONE_DIGITS.contains(&n.len()) && !n.starts_with('0') => Ok(Some(format!("+{n}"))),
        _ => Err(bad("use an international number, like +249…")),
    }
}

/// A stage id as the CRM writes it: capitals and underscores.
///
/// # Errors
/// When it is not shaped like one.
pub fn check_stage(stage: &str) -> Result<(), SalesError> {
    if !stage.is_empty() && stage.len() <= MAX_STAGE && stage.chars().all(|c| c.is_ascii_uppercase() || c == '_') {
        Ok(())
    } else {
        Err(bad("not a stage"))
    }
}

/// A note on a record: trimmed, not blank, at most [`MAX_NOTE`] characters.
///
/// # Errors
/// When it is blank or too long.
pub fn clean_note(note: &str) -> Result<String, SalesError> {
    let n = note.trim();
    if n.is_empty() || n.chars().count() > MAX_NOTE {
        return Err(bad("the note is blank or too long (500 characters at most)"));
    }
    Ok(n.to_owned())
}

/// A job key: letters, digits and `- _ . :` (`hermes:hogwarts-crm-activity`), at most [`MAX_KEY`] characters.
#[must_use]
pub fn valid_job_key(key: &str) -> bool {
    !key.is_empty() && key.len() <= MAX_KEY && key.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':'))
}

#[cfg(test)]
#[path = "crm_test.rs"]
mod tests;
