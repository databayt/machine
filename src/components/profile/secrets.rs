use super::{
    config::BUILTIN_SECRETS,
    keychain::SecretStore,
    types::{ProfileError, Resolved},
};

/// `<login>/<name>`. A computer with no profile of its own keeps the login it signed in with, also when it answers as a person
/// ([`super::resolve_in`]): what it stored before stays where it was.
pub(crate) fn account(resolved: &Resolved, name: &str) -> String {
    let p = &resolved.profile;
    format!("{}/{name}", if resolved.explicit { &p.login } else { &p.github })
}

fn allowed(resolved: &Resolved, name: &str) -> Result<(), ProfileError> {
    if BUILTIN_SECRETS.contains(&name) || resolved.secrets.iter().any(|s| s == name) {
        Ok(())
    } else {
        Err(ProfileError::NotAllowed(name.to_owned()))
    }
}

/// Stores a secret the profile lists. The value is trimmed (a pasted trailing newline breaks keys).
///
/// # Errors
/// When the name is not in the profile, the value is empty, too long or has control characters, or the store fails.
pub fn store_secret(
    store: &impl SecretStore,
    resolved: &Resolved,
    name: &str,
    value: &str,
) -> Result<(), ProfileError> {
    allowed(resolved, name)?;
    let value = value.trim();
    if value.is_empty() || value.len() > 8192 || value.chars().any(char::is_control) {
        return Err(ProfileError::BadValue);
    }
    store
        .set(&account(resolved, name), value)
        .map_err(ProfileError::Store)?;
    // kun's scripts read the bare name, so a model-route key is written there too.
    if BUILTIN_SECRETS.contains(&name) {
        store.set(name, value).map_err(ProfileError::Store)?;
    }
    Ok(())
}

/// Whether a secret the profile lists is stored. Never returns the value.
///
/// # Errors
/// When the name is not in the profile or the store cannot be read.
pub fn secret_present(
    store: &impl SecretStore,
    resolved: &Resolved,
    name: &str,
) -> Result<bool, ProfileError> {
    allowed(resolved, name)?;
    Ok(store
        .get(&account(resolved, name))
        .map_err(ProfileError::Store)?
        .is_some())
}

/// One stored secret the profile may use. The value stays in Rust: only run setup reads it.
///
/// # Errors
/// When the name is not allowed or the store cannot be read.
pub fn read_secret(
    store: &impl SecretStore,
    resolved: &Resolved,
    name: &str,
) -> Result<Option<String>, ProfileError> {
    allowed(resolved, name)?;
    store.get(&account(resolved, name)).map_err(ProfileError::Store)
}

/// Every stored secret of the profile as `(NAME, value)`, for the environment of one run.
///
/// # Errors
/// When the store cannot be read.
pub fn secret_env(
    store: &impl SecretStore,
    resolved: &Resolved,
) -> Result<Vec<(String, String)>, ProfileError> {
    let mut env = Vec::new();
    for name in &resolved.secrets {
        if let Some(v) = store
            .get(&account(resolved, name))
            .map_err(ProfileError::Store)?
        {
            env.push((name.clone(), v));
        }
    }
    Ok(env)
}
