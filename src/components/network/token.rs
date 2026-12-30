//! The machine token: one bearer secret per kun login, kept in the OS credential store beside
//! the profile's secrets (same service) under its own account, so it is valid for every profile
//! and never reaches JS or a run's environment.

use crate::profile::{OsStore, SecretStore};

/// The account name the token lives under.
pub const SECRET_NAME: &str = "KUN_MACHINE_TOKEN";

fn login() -> String {
    crate::settings::load().map(|s| s.login).unwrap_or_default()
}

/// `<login>/KUN_MACHINE_TOKEN`; `_` stands in for a machine with no login.
fn account(login: &str) -> String {
    format!(
        "{}/{SECRET_NAME}",
        if login.is_empty() { "_" } else { login }
    )
}

/// A token is a single printable token with no spaces.
fn clean(token: &str) -> Result<String, String> {
    let t = token.trim();
    if t.is_empty() || t.len() > 512 || t.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("token is empty, too long or has spaces".to_owned());
    }
    Ok(t.to_owned())
}

/// Stores `token` for `login`.
///
/// # Errors
/// When the token is malformed or the store refuses it.
pub fn store(store: &impl SecretStore, login: &str, token: &str) -> Result<(), String> {
    store.set(&account(login), &clean(token)?)
}

/// Reads the token for `login`.
///
/// # Errors
/// When the store cannot be read.
pub fn read(store: &impl SecretStore, login: &str) -> Result<Option<String>, String> {
    store.get(&account(login))
}

/// The token for `login`, falling back to the no-login account (`_`). Before databayt/machine#32 the
/// first registration stored the token under `_` and only then saved the login kun named, so the
/// heartbeat looked under the new login and found nothing. A token found under `_` is copied to
/// the login's own account, so the next read is direct.
///
/// # Errors
/// When the store cannot be read.
pub fn read_for(store: &impl SecretStore, login: &str) -> Result<Option<String>, String> {
    let own = read(store, login)?;
    if own.is_some() || login.is_empty() {
        return Ok(own);
    }
    let orphan = read(store, "")?;
    if let Some(t) = &orphan {
        // A failed copy only means the fallback runs again next time.
        let _ = store.set(&account(login), t);
    }
    Ok(orphan)
}

/// The token of the login saved in settings; `KUN_MACHINE_TOKEN` in the environment wins (dev). In an own space there is
/// none: every call to kun reads its token here, so nothing the person writes can be sent.
///
/// # Errors
/// When the store cannot be read.
pub fn load() -> Result<Option<String>, String> {
    if crate::space::own() {
        return Ok(None);
    }
    if let Some(t) = std::env::var("KUN_MACHINE_TOKEN")
        .ok()
        .and_then(|t| clean(&t).ok())
    {
        return Ok(Some(t));
    }
    let login = login();
    TOKEN.try_get_or_compute(&login, false, || read_for(&OsStore, &login))
}

/// The token read from the credential store (~100 ms a read on macOS), kept 60 s per login so a burst
/// of API calls pays once. [`save`] and the registration drop it.
static TOKEN: crate::ttl::Ttl<String, Option<String>> = crate::ttl::Ttl::new(std::time::Duration::from_mins(1));

/// Forgets the cached token: a new one was stored.
pub fn forget() {
    TOKEN.invalidate();
}

/// Stores the token for the login saved in settings.
///
/// # Errors
/// See [`store`].
pub fn save(token: &str) -> Result<(), String> {
    let saved = store(&OsStore, &login(), token);
    forget();
    saved
}
