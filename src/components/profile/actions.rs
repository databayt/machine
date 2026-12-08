use tauri::{Runtime, ipc::Invoke};

use super::{
    keychain::OsStore,
    queries::current,
    secrets::{secret_present, store_secret},
    types::{MachineProfile, ProfileError},
};

/// `profile` — this machine's profile (the full-access default when there is none).
#[tauri::command(async)]
fn profile() -> Result<MachineProfile, ProfileError> {
    current().map(|r| r.profile)
}

/// `set_secret` — stores a secret the profile lists in the OS credential store.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn set_secret(name: String, value: String) -> Result<(), ProfileError> {
    store_secret(&OsStore, &current()?, &name, &value)
}

/// `has_secret` — whether a listed secret is stored. The value never leaves Rust.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn has_secret(name: String) -> Result<bool, ProfileError> {
    secret_present(&OsStore, &current()?, &name)
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![profile, set_secret, has_secret]
}
