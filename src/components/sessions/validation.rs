use super::types::SessionsError;

pub(super) fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// A task id / issue ref (`kun#12`, a task id): at most 128 characters of `[A-Za-z0-9_.#:/-]`; anything else is dropped.
pub(super) fn clean_task(raw: &str) -> Option<String> {
    let t = raw.trim();
    let ok = !t.is_empty()
        && t.len() <= 128
        && t.chars().all(|c| c.is_ascii_alphanumeric() || "_.#:/-".contains(c));
    ok.then(|| t.to_owned())
}

/// A sub-department or block word: 1 to 48 characters of `[a-z0-9-]`; anything else is dropped.
#[must_use]
pub fn clean_keyword(raw: &str) -> Option<String> {
    let t = raw.trim();
    let ok = !t.is_empty()
        && t.len() <= 48
        && t.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    ok.then(|| t.to_owned())
}

pub(super) fn clean_title(title: &str) -> Result<String, SessionsError> {
    let t = title.split_whitespace().collect::<Vec<_>>().join(" ");
    let n = t.chars().count();
    if n == 0 || t.chars().any(char::is_control) {
        return Err(SessionsError::BadTitle);
    }
    Ok(if n > 120 {
        t.chars().take(120).collect()
    } else {
        t
    })
}
