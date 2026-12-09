//! settings.json on disk: where it lives, reading it, writing it atomically.

use std::{
    fs, io,
    path::{Path, PathBuf},
};

use super::{Settings, SettingsError};

pub(crate) fn machine_dir() -> Result<PathBuf, SettingsError> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Ok(PathBuf::from(p).join("machine")),
        _ => dirs::home_dir()
            .map(|h| h.join(".kun/machine"))
            .ok_or(SettingsError::NoHome),
    }
}

/// Defaults when the file does not exist yet.
///
/// # Errors
/// When the file cannot be read or is damaged.
pub fn load_in(dir: &Path) -> Result<Settings, SettingsError> {
    match fs::read_to_string(dir.join("settings.json")) {
        Ok(s) => serde_json::from_str(&s).map_err(|e| SettingsError::Corrupt(e.to_string())),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(Settings::default()),
        Err(e) => Err(e.into()),
    }
}

/// Validates, then writes atomically.
///
/// # Errors
/// On invalid fields or a file failure.
pub fn save_in(dir: &Path, settings: Settings) -> Result<Settings, SettingsError> {
    let settings = settings.validated()?;
    fs::create_dir_all(dir)?;
    let json = serde_json::to_string_pretty(&settings)
        .map_err(|e| SettingsError::Corrupt(e.to_string()))?;
    let tmp = dir.join("settings.json.tmp");
    fs::write(&tmp, json)?;
    fs::rename(&tmp, dir.join("settings.json"))?;
    Ok(settings)
}

/// The saved settings as stored (the department may be empty). See [`load_effective`] for the one to act on.
///
/// # Errors
/// See [`load_in`].
pub fn load() -> Result<Settings, SettingsError> {
    load_in(&machine_dir()?)
}

/// The saved settings with the department resolved against this machine's profile. When the
/// profile cannot be read (kun not cloned yet) the stored value is returned as is.
///
/// # Errors
/// See [`load_in`].
pub fn load_effective() -> Result<Settings, SettingsError> {
    let s = load()?;
    Ok(match crate::profile::current() {
        Ok(r) => s.effective(&r.profile),
        Err(_) => s,
    })
}
