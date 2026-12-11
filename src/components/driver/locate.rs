use std::{
    ffi::OsString,
    path::{Path, PathBuf},
};

use super::{DriverKind, DriverStatus, config::SESSION_MARKERS, shim};

/// The program for `kind` in `dirs`, under its own name first, then its aliases.
pub(crate) fn find_driver(kind: DriverKind, dirs: &[PathBuf]) -> Option<PathBuf> {
    std::iter::once(kind.binary())
        .chain(kind.aliases().iter().copied())
        .find_map(|name| find_binary(name, dirs))
}

/// The inherited names that are a parent session's markers, to drop from every spawned agent.
pub(super) fn session_markers(inherited: impl Iterator<Item = String>) -> Vec<String> {
    inherited.filter(|k| SESSION_MARKERS.contains(&k.as_str())).collect()
}

/// The [`session_markers`] of this process's own environment.
pub(crate) fn own_session_markers() -> Vec<String> {
    session_markers(std::env::vars_os().filter_map(|(k, _)| k.into_string().ok()))
}

/// Apps launched from the Finder or Start menu get a minimal PATH, so look where
/// the CLIs' own installers put them before falling back to PATH.
pub(crate) fn search_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(home) = dirs::home_dir() {
        for sub in [
            ".local/bin",
            ".opencode/bin",
            ".npm-global/bin",
            ".bun/bin",
            ".cargo/bin",
        ] {
            dirs.push(home.join(sub));
        }
    }
    if cfg!(windows) {
        dirs.extend(windows_dirs(
            std::env::var_os("LOCALAPPDATA").map(PathBuf::from),
            std::env::var_os("USERPROFILE").map(PathBuf::from),
            std::env::var_os("APPDATA").map(PathBuf::from),
        ));
        // Git for Windows: bash.exe and the unix tools the launcher scripts use.
        dirs.extend(crate::terminal::git_dirs());
    }
    dirs.extend(unix_tool_dirs());
    if let Some(path) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&path));
    }
    dirs.extend(current_path_dirs());
    dirs
}

/// The folders on the PATH Windows would give a new program now: the machine's, then the person's. A running
/// app keeps the PATH it was started with, so a tool installed a moment ago is only on this one. They go
/// last: what the app already finds keeps its place. Empty elsewhere.
#[cfg(windows)]
pub(crate) fn current_path_dirs() -> Vec<PathBuf> {
    use winreg::{RegKey, enums};
    let read = |root, key: &str| RegKey::predef(root).open_subkey(key).and_then(|k| k.get_value::<String, _>("Path")).unwrap_or_default();
    let machine = read(enums::HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment");
    let person = read(enums::HKEY_CURRENT_USER, "Environment");
    [machine, person].iter().flat_map(|raw| registry_path_dirs(raw, |name| std::env::var(name).ok())).collect()
}

#[cfg(not(windows))]
pub(crate) fn current_path_dirs() -> Vec<PathBuf> {
    Vec::new()
}

/// A registry `Path` value as folders: split on `;`, quotes and blanks dropped, `%NAME%` filled from `var`.
/// An entry naming an unknown variable is dropped: it is no folder.
#[cfg_attr(not(windows), allow(dead_code))]
pub(super) fn registry_path_dirs(raw: &str, var: impl Fn(&str) -> Option<String>) -> Vec<PathBuf> {
    raw.split(';')
        .map(|e| e.trim().trim_matches('"'))
        .filter(|e| !e.is_empty())
        .filter_map(|entry| {
            let mut out = String::new();
            let mut rest = entry;
            while let Some((before, after)) = rest.split_once('%') {
                let (name, tail) = after.split_once('%')?;
                out.push_str(before);
                out.push_str(&var(name)?);
                rest = tail;
            }
            out.push_str(rest);
            Some(PathBuf::from(out))
        })
        .collect()
}

/// Where Homebrew and the system keep their programs: `/opt/homebrew/bin` (Apple silicon),
/// `/usr/local/bin`, `/usr/bin`, and Linuxbrew on Linux. Windows has none of these folders (a
/// path like `/usr/bin` there would mean `C:\usr\bin`), so it gets none: its own installers' dirs
/// are in [`search_dirs`] and Git's unix tools come from `terminal::git_dirs`.
pub(crate) fn unix_tool_dirs() -> Vec<PathBuf> {
    if cfg!(windows) {
        return Vec::new();
    }
    let mut dirs: Vec<PathBuf> = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"].map(PathBuf::from).to_vec();
    if cfg!(target_os = "linux") {
        dirs.push(PathBuf::from("/home/linuxbrew/.linuxbrew/bin"));
    }
    dirs
}

/// `dirs` as a PATH value: existing folders only, each once, in order.
pub(crate) fn run_path(dirs: &[PathBuf]) -> std::ffi::OsString {
    let mut seen: Vec<&PathBuf> = Vec::new();
    for d in dirs {
        if d.is_dir() && !seen.contains(&d) {
            seen.push(d);
        }
    }
    std::env::join_paths(seen).unwrap_or_default()
}

/// Where the Windows installers put the CLIs: `%LOCALAPPDATA%\Programs\claude`,
/// `%USERPROFILE%\.local\bin` and the npm global `%APPDATA%\npm`.
pub(super) fn windows_dirs(
    local_app_data: Option<PathBuf>,
    user_profile: Option<PathBuf>,
    app_data: Option<PathBuf>,
) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(p) = local_app_data {
        dirs.push(p.join("Programs").join("claude"));
        dirs.push(p.join("Programs"));
    }
    if let Some(p) = user_profile {
        dirs.push(p.join(".local").join("bin"));
    }
    if let Some(p) = app_data {
        dirs.push(p.join("npm"));
    }
    dirs
}

/// The file names to look for `name` under. Windows: npm also writes an extensionless Unix shell script
/// (`codex`) beside `codex.cmd`, and `CreateProcess` cannot run it, so only `.exe` then `.cmd` are tried; a
/// name that already carries an extension (`llama-server.exe`) is looked for as given. Elsewhere: the name.
/// A purely numeric tail (`python3.12`) is a version, not an extension, and a `.sh` (`kun-free.sh`) is a Unix script
/// Windows cannot start: there it is found only through a `.cmd` beside it, so the lane never shows as installed and fails.
#[must_use]
pub(super) fn candidates(name: &str, windows: bool) -> Vec<String> {
    let has_ext = Path::new(name).extension().is_some_and(|e| e != "sh" && !e.to_string_lossy().chars().all(|c| c.is_ascii_digit()));
    if !windows || has_ext {
        return vec![name.to_owned()];
    }
    vec![format!("{name}.exe"), format!("{name}.cmd")]
}

/// The first of `candidates` in the first of `dirs` that has one.
pub(super) fn pick_binary(name: &str, dirs: &[PathBuf], windows: bool) -> Option<PathBuf> {
    let names = candidates(name, windows);
    dirs.iter().find_map(|dir| names.iter().map(|n| dir.join(n)).find(|p| p.is_file()))
}

pub(crate) fn find_binary(name: &str, dirs: &[PathBuf]) -> Option<PathBuf> {
    pick_binary(name, dirs, cfg!(windows))
}

/// Node in `dirs`: `node` on macOS and Linux, `node.exe` on Windows. Every script the app runs
/// with node finds it here; a bare file named `node` never matches on Windows (machine#173).
pub(crate) fn find_node(dirs: &[PathBuf]) -> Option<PathBuf> {
    pick_node(dirs, cfg!(windows))
}

pub(super) fn pick_node(dirs: &[PathBuf], windows: bool) -> Option<PathBuf> {
    let name = if windows { "node.exe" } else { "node" };
    dirs.iter().map(|d| d.join(name)).find(|p| p.is_file())
}

/// The program and leading arguments that really run a program `find_binary` returned: itself, except an
/// npm `.cmd` shim, which becomes node plus its script (a `.cmd` cannot take a prompt with line breaks).
/// Every spawn of a found CLI goes through this, inside `crate::quiet::hidden`.
#[must_use]
pub(crate) fn command_for(path: &Path) -> (PathBuf, Vec<OsString>) {
    command_for_in(path, &search_dirs())
}

/// [`command_for`] with the folders to find node in when the shim has none beside it.
#[must_use]
pub(crate) fn command_for_in(path: &Path, dirs: &[PathBuf]) -> (PathBuf, Vec<OsString>) {
    shim::command_for_in(path, dirs)
}

/// Which drivers are installed here. Being signed in is checked by running them.
#[must_use]
pub fn detect() -> Vec<DriverStatus> {
    let dirs = search_dirs();
    DriverKind::ALL
        .into_iter()
        .map(|kind| {
            let path = find_driver(kind, &dirs);
            DriverStatus {
                kind,
                installed: path.is_some(),
                path: path.map(|p| p.display().to_string()),
            }
        })
        .collect()
}
