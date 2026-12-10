use super::{
    config::FIELD_MAX,
    types::{AccountsError, BrandRef, EntityInput},
};

/// A recipe id, as kun's schema has it: lowercase words joined by single dashes.
#[must_use]
pub fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 48
        && id.split('-').all(|w| !w.is_empty() && w.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit()))
}

/// `person`, `org`, or `brand:<id>` with a brand the entity lists. Pure.
#[must_use]
pub fn valid_target(target: &str, brands: &[BrandRef]) -> bool {
    match target.strip_prefix("brand:") {
        Some(b) => valid_id(b) && brands.iter().any(|x| x.id == b),
        None => matches!(target, "person" | "org"),
    }
}

/// The prefixes keys and tokens carry, matched as written (a name like "Akiah" or a handle like "xoxo" is not one) and
/// only on a value long enough to be one.
const SECRET_PREFIXES: [&str; 8] = ["sk-", "ghp_", "gho_", "github_pat_", "xoxb-", "AKIA", "eyJ", "pk_live"];
const SECRET_MIN: usize = 16;

/// Whether a value looks like a key or a token: entity.json is not a place for either.
#[must_use]
pub fn looks_secret(v: &str) -> bool {
    (v.len() >= SECRET_MIN && SECRET_PREFIXES.iter().any(|p| v.starts_with(p)))
        || (v.len() >= 32 && !v.contains(' ') && v.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '=')))
}

fn plain(v: &str) -> bool {
    let n = v.chars().count();
    n > 0 && n <= FIELD_MAX && v == v.trim() && !v.chars().any(char::is_control) && !looks_secret(v)
}

fn domain_ok(d: &str) -> bool {
    d.len() <= 253
        && d.contains('.')
        && d.split('.').all(|l| {
            !l.is_empty() && l.len() <= 63 && !l.starts_with('-') && !l.ends_with('-') && l.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        })
}

fn handle_ok(h: &str) -> bool {
    h.len() <= 39
        && h.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
        && h.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

fn email_ok(e: &str) -> bool {
    e.len() <= 254
        && !e.chars().any(|c| c.is_whitespace() || c.is_control())
        && e.split_once('@').is_some_and(|(local, host)| !local.is_empty() && !local.contains('@') && domain_ok(&host.to_ascii_lowercase()))
}

/// Checks the form before anything is written.
///
/// # Errors
/// [`AccountsError::Invalid`] naming the field.
pub fn check_input(i: &EntityInput) -> Result<(), AccountsError> {
    if !plain(&i.org_name) {
        return Err(AccountsError::Invalid("the organisation name is empty, too long or not a plain name"));
    }
    if !plain(&i.domain) || !domain_ok(&i.domain) {
        return Err(AccountsError::Invalid("the domain must be lowercase, like example.org"));
    }
    if !plain(&i.name) {
        return Err(AccountsError::Invalid("your name is empty, too long or not a plain name"));
    }
    if !plain(&i.handle) || !handle_ok(&i.handle) {
        return Err(AccountsError::Invalid("the handle is letters, digits, dot, dash and underscore only"));
    }
    if !plain(&i.email) || !email_ok(&i.email) {
        return Err(AccountsError::Invalid("the email address is not valid"));
    }
    Ok(())
}

/// A slug for a new entity: the first label of its domain (always ASCII, unlike a name).
#[must_use]
pub(super) fn slug_of(domain: &str) -> String {
    let label = domain.split('.').next().unwrap_or_default();
    let s: String = label.chars().filter(char::is_ascii_alphanumeric).map(|c| c.to_ascii_lowercase()).collect();
    if s.is_empty() { "kun".to_owned() } else { s }
}
