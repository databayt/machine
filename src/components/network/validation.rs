/// `databayt/<repo>#<number>`.
#[must_use]
pub fn valid_task_id(id: &str) -> bool {
    let Some((repo, number)) = id.strip_prefix("databayt/").and_then(|r| r.split_once('#')) else {
        return false;
    };
    !repo.is_empty()
        && repo.len() <= 100
        && repo
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '_' | '-'))
        && !number.is_empty()
        && number.len() <= 9
        && number.chars().all(|c| c.is_ascii_digit())
}

/// A kun login: lowercase letters, digits and `-`, 1 to 32 characters.
pub(super) fn valid_to(s: &str) -> bool {
    crate::profile::valid_login(s)
}
