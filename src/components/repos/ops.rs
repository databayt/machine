//! repos — the logic, with the root folder and the clone base injected so tests run on temp dirs.

use std::path::PathBuf;

use super::model::RepoError;

/// Where the repos come from. Tests point it at a `file://` folder of bare repos.
pub const GITHUB_BASE: &str = "https://github.com/databayt";

/// The default shallow depth of a clone; `0` asks for the full history.
pub(super) const DEFAULT_DEPTH: u32 = 50;

/// The built-in root: `<workspace root>/repos`.
///
/// # Errors
/// When there is no home folder and no `KUN_HOME`.
pub(super) fn default_root() -> Result<PathBuf, RepoError> {
    crate::pack::workspace_root()
        .map(|p| p.join("repos"))
        .map_err(|_| RepoError::NoHome)
}

/// machine's file for the chosen root.
pub(super) fn setting_file() -> Result<PathBuf, RepoError> {
    crate::pack::machine_dir()
        .map(|d| d.join(super::root::SETTING_FILE))
        .map_err(|_| RepoError::NoHome)
}

/// The installer's state file, when this computer has one. Not consulted under a `KUN_HOME`
/// override, which is how tests and sandboxes keep to their own folder.
pub(super) fn installer_file() -> Option<PathBuf> {
    if std::env::var_os("KUN_HOME").is_some_and(|v| !v.is_empty()) {
        return None;
    }
    let xdg = std::env::var_os("XDG_CONFIG_HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from);
    let app_data = std::env::var_os("APPDATA")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from);
    super::root::installer_state_path(&dirs::home_dir()?, xdg.as_deref(), app_data.as_deref())
}

/// The root folder of every clone: the saved choice, else the installer's `reposDir`, else
/// `~/Kun/repos`. Every caller (pack, chat, the heartbeat, tasks) asks here.
///
/// # Errors
/// When there is no home folder and no `KUN_HOME`.
pub fn repos_root() -> Result<PathBuf, RepoError> {
    let default = default_root()?;
    Ok(super::root::resolve(&setting_file()?, installer_file().as_deref(), &default).0)
}

pub(super) fn valid(name: &str) -> Result<(), RepoError> {
    if crate::pack::valid_name(name) {
        Ok(())
    } else {
        Err(RepoError::BadName(name.to_owned()))
    }
}

/// `https://github.com/databayt/<name>` or the same with `.git`: nothing else may be an origin.
pub(super) fn remote_name(url: &str) -> Option<&str> {
    let rest = url.strip_prefix("https://github.com/databayt/")?;
    let name = rest.strip_suffix(".git").unwrap_or(rest);
    crate::pack::valid_name(name).then_some(name)
}

pub use super::{
    scan::{local_paths, local_repos},
    sync::{SyncEvent, SyncState, sync_all},
};
pub(super) use super::{
    edit::{remote_url_in, remove_in, set_mode_in, set_remote_in, sweep_in},
    scan::rows,
    sync::{clone_or_adopt_in, pull_in},
};
