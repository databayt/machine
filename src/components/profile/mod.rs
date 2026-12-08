//! profile — what this machine is allowed to do.
//!
//! `machines/<login>.json` in the kun checkout describes one teammate's machine: departments,
//! repos, access level and the secret names they may store. `current()` loads the file for the
//! login saved in settings. No login or no file means the full-access default, so the
//! founder's own machine behaves as it always did. A file that exists but cannot be read is an
//! error, never silently full access.
//!
//! This is configuration, not a wall: the person administers their own laptop. The boundary is
//! that they only receive what the profile lists. Secrets live in the OS credential store and
//! never travel to JS: `set_secret` takes a value in, nothing returns one.

mod actions;
mod config;
mod keychain;
#[cfg(target_os = "macos")]
mod mac_keychain;
mod queries;
mod raw;
mod secrets;
mod types;
mod validation;

pub use config::BUILTIN_SECRETS;
pub use keychain::{OsStore, SecretStore, keychain_get};
pub use queries::{current, effective_department, repo_allowed, resolve_in};
#[allow(unused_imports)] // brain's tests read it; the app build does not
pub(crate) use secrets::account;
pub use secrets::{read_secret, secret_env, secret_present, store_secret};
pub use types::{
    Access, CatalogAccess, CodeAccess, Department, HomeCard, MachineProfile, ProfileError, RepoTag, Resolved,
    SkillRef, WorkspaceAccess,
};
pub use validation::valid_login;

use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("profile").invoke_handler(actions::handler()).build()
}

#[cfg(test)]
#[path = "mod_test.rs"]
mod tests;
