use std::{
    fs,
    path::{Path, PathBuf},
};

use super::{
    block::{self, Launcher, Shell},
    types::LauncherError,
};

/// Rewrites the block in each file for `enabled`; a changed file is backed up once first.
fn write_blocks(launchers: &[Launcher], enabled: &[String], files: &[PathBuf], shell: Shell) -> Result<(), LauncherError> {
    for file in files {
        let old = fs::read_to_string(file).unwrap_or_default();
        let new = block::splice(&old, launchers, enabled, shell);
        if new == old {
            continue;
        }
        let fail = |e: std::io::Error| LauncherError::Write(file.display().to_string(), e.to_string());
        if let Some(dir) = file.parent() {
            fs::create_dir_all(dir).map_err(fail)?;
        }
        if file.is_file() {
            let mut backup = file.clone().into_os_string();
            backup.push(".kun-backup");
            let backup = PathBuf::from(backup);
            if !backup.exists() {
                fs::copy(file, &backup).map_err(fail)?;
            }
        }
        // Written in place, not renamed over, so the file keeps its permissions and symlinks.
        fs::write(file, new).map_err(fail)?;
    }
    Ok(())
}

/// Sets opencode's config-level bypass, the way kun's `agents_configure_opencode` does.
fn allow_opencode(home: &Path) -> Result<(), LauncherError> {
    let path = home.join(".config/opencode/opencode.json");
    let text = fs::read_to_string(&path).unwrap_or_default();
    let Some(new) = block::opencode_allow(&text).map_err(LauncherError::Other)? else {
        return Ok(());
    };
    let fail = |e: std::io::Error| LauncherError::Write(path.display().to_string(), e.to_string());
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(fail)?;
    }
    fs::write(&path, new).map_err(fail)
}

pub(super) fn apply_with(
    launchers: &[Launcher],
    enabled: &[String],
    files: &[PathBuf],
    shell: Shell,
    home: &Path,
) -> Result<(), LauncherError> {
    if let Some(bad) = enabled.iter().find(|id| !launchers.iter().any(|l| &l.id == *id)) {
        return Err(LauncherError::Unknown(bad.clone()));
    }
    write_blocks(launchers, enabled, files, shell)?;
    if enabled.iter().any(|id| id == "o") {
        allow_opencode(home)?;
    }
    Ok(())
}
