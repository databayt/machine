//! The commands the page calls.

use tauri::{Runtime, ipc::Invoke};

use super::{Settings, SettingsError, load_effective, machine_dir, save_in};
use crate::driver::{self, DriverStatus};

/// `load` — the saved settings, or defaults, with the department the machine acts on.
#[tauri::command(async)]
fn load_settings() -> Result<Settings, SettingsError> {
    load_effective()
}

/// `save` — validate, check the department against the profile of the login being saved, store.
/// Without a readable profile (kun not cloned yet) only the name check applies.
#[tauri::command(async)]
fn save(settings: Settings) -> Result<Settings, SettingsError> {
    let mut settings = settings.validated()?;
    if let Ok(r) = crate::pack::kun_dir()
        .map_err(|e| e.to_string())
        .and_then(|k| {
            crate::profile::resolve_in(&k, &settings.login, settings.driver)
                .map_err(|e| e.to_string())
        })
    {
        settings.authorized_for(&r.profile)?;
        settings = settings.normalized(&r.profile);
    }
    save_in(&machine_dir()?, settings)
}

/// `detect` — which agent CLIs are installed here.
#[tauri::command(async)]
fn detect() -> Vec<DriverStatus> {
    driver::detect()
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![load_settings, save, detect]
}
