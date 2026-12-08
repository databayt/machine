use super::config::PHASES;

pub(super) fn clip(text: &str, max: usize) -> String {
    text.trim().chars().take(max).collect()
}
/// A step id: `brew`, `gh`, `claude.cli`, `repo.kun`.
#[must_use]
pub fn valid_step_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}
/// gh's device code: `XXXX-XXXX`, letters and digits.
#[must_use]
pub fn valid_code(code: &str) -> bool {
    let mut parts = code.split('-');
    let (Some(a), Some(b), None) = (parts.next(), parts.next(), parts.next()) else { return false };
    [a, b].iter().all(|p| p.len() == 4 && p.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit()))
}
/// A GitHub login: letters, digits and single dashes, at most 39.
#[must_use]
pub fn valid_login(login: &str) -> bool {
    !login.is_empty() && login.len() <= 39 && login.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}
/// A phase name from `PROGRESS:`: one of [`PHASES`], or a number from an old script (the foundation).
pub(super) fn phase_from(raw: &str) -> Option<&'static str> {
    let raw = raw.trim();
    if let Some(p) = PHASES.iter().find(|p| **p == raw) {
        return Some(p);
    }
    (!raw.is_empty() && raw.chars().all(|c| c.is_ascii_digit())).then_some("foundation")
}
/// A sign-in code a CLI prints: letters, digits and dashes (`XXXX-XXXXX`).
#[must_use]
pub fn valid_auth_code(code: &str) -> bool {
    (3..=16).contains(&code.len()) && code.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}
/// A login name that is safe to interpolate into the root command: lowercase, as the contract requires
/// (`^[a-z_][a-z0-9_.-]*$`), at most 32 characters.
#[must_use]
pub fn valid_user(user: &str) -> bool {
    let mut chars = user.chars();
    let Some(first) = chars.next() else { return false };
    user.len() <= 32 && (first.is_ascii_lowercase() || first == '_') && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '_' | '.' | '-'))
}
