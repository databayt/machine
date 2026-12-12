use super::{
    config::{ACTIONS, KEY_MAX, LOG_DEFAULT, LOG_MAX, MARKER},
    types::{Job, JobsError},
};

// ---------------------------------------------------------------- pure

/// Whether this `jobs.mjs` is the one whose output this module reads.
#[must_use]
pub fn source_is_new(source: &str) -> bool {
    source.contains(MARKER)
}

/// A key is one to 160 characters of letters, digits and `: . _ / - [ ] *` and spaces, starting with a letter or a
/// digit (so it can never read as an option).
#[must_use]
pub fn valid_key(key: &str) -> bool {
    let mut chars = key.chars();
    chars.next().is_some_and(|c| c.is_ascii_alphanumeric())
        && key.len() <= KEY_MAX
        && key.chars().all(|c| {
            c.is_ascii_alphanumeric()
                || matches!(c, ':' | '.' | '_' | '/' | '-' | '[' | ']' | '*' | ' ')
        })
}

/// A time of day as `HH:MM`, 00:00 to 23:59.
#[must_use]
pub fn valid_time(time: &str) -> bool {
    let b = time.as_bytes();
    b.len() == 5
        && b[2] == b':'
        && b[..2].iter().chain(&b[3..]).all(u8::is_ascii_digit)
        && time[..2].parse::<u8>().is_ok_and(|h| h < 24)
        && time[3..].parse::<u8>().is_ok_and(|m| m < 60)
}

/// The log length the page may ask for: its own number cut to `1..=LOG_MAX`, else the default.
#[must_use]
pub fn log_lines(asked: Option<u32>) -> u32 {
    asked.map_or(LOG_DEFAULT, |n| n.clamp(1, LOG_MAX))
}
/// Whether `verb` may be asked of the job with this key in this list: a valid key, listed, and offering the verb.
///
/// # Errors
/// [`JobsError::BadKey`], [`JobsError::NotFound`] or [`JobsError::NotAllowed`].
pub fn check_action<'a>(jobs: &'a [Job], key: &str, verb: &str) -> Result<&'a Job, JobsError> {
    if !valid_key(key) {
        return Err(JobsError::BadKey);
    }
    let job = jobs
        .iter()
        .find(|j| j.key == key)
        .ok_or(JobsError::NotFound)?;
    if ACTIONS.contains(&verb) && job.actions.iter().any(|a| a == verb) {
        Ok(job)
    } else {
        Err(JobsError::NotAllowed)
    }
}

/// The schedule modes the page may ask for.
pub(super) const MODES: [&str; 3] = ["auto", "time", "interval"];

/// The argv words after `mode <key>` for a mode and its value: `auto`, `time HH:MM` or `every N` (N = 1 to 24 hours).
///
/// # Errors
/// [`JobsError::BadMode`] for an unknown mode or a value that does not fit it; [`JobsError::BadTime`] for a bad time.
pub fn mode_words(mode: &str, value: Option<&str>) -> Result<Vec<String>, JobsError> {
    match (mode, value) {
        ("auto", None) => Ok(vec!["auto".to_owned()]),
        ("time", Some(t)) if valid_time(t) => Ok(vec!["time".to_owned(), t.to_owned()]),
        ("time", Some(_)) => Err(JobsError::BadTime),
        ("interval", Some(n)) if n.len() <= 2 && n.bytes().all(|b| b.is_ascii_digit()) && n.parse::<u8>().is_ok_and(|h| (1..=24).contains(&h)) => {
            Ok(vec!["every".to_owned(), n.parse::<u8>().unwrap_or(1).to_string()])
        }
        _ => Err(JobsError::BadMode),
    }
}
