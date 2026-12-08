use crate::pack;

/// A login: lowercase letters, digits and `-`, 1 to 32 characters.
#[must_use]
pub fn valid_login(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 32
        && s.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

pub(super) fn valid_secret_name(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 64
        && s.chars()
            .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
}

/// A catalog id: `<type>:<name>`, lowercase.
pub(super) fn valid_id(s: &str) -> bool {
    s.split_once(':').is_some_and(|(t, n)| {
        !t.is_empty() && t.chars().all(|c| c.is_ascii_lowercase()) && pack::valid_name(n)
    })
}
