use std::path::{Path, PathBuf};

/// `<kun>/.claude/skills/provision/scripts/provision.mjs`.
pub(super) fn script_path(kun: &Path) -> PathBuf {
    kun.join(".claude/skills/provision/scripts/provision.mjs")
}

/// Folders a GUI app must look in: Finder-launched apps start with a minimal PATH.
fn node_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(home) = dirs::home_dir() {
        dirs.push(home.join(".volta/bin"));
        dirs.push(home.join(".local/bin"));
        let mut nvm: Vec<PathBuf> = std::fs::read_dir(home.join(".nvm/versions/node"))
            .into_iter()
            .flatten()
            .filter_map(Result::ok)
            .map(|e| e.path().join("bin"))
            .collect();
        nvm.sort();
        nvm.reverse();
        dirs.extend(nvm);
    }
    dirs.extend(crate::driver::unix_tool_dirs());
    if cfg!(windows) {
        // The Node.js installer's folder, in case the app was started with a trimmed PATH.
        if let Some(program_files) = std::env::var_os("ProgramFiles") {
            dirs.push(PathBuf::from(program_files).join("nodejs"));
        }
    }
    if let Some(path) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&path));
    }
    dirs.extend(crate::driver::current_path_dirs());
    dirs
}

/// `prefix` (existing folders only, each once) in front of `inherited`, joined with the platform separator.
pub(super) fn prepend_path(prefix: &[PathBuf], inherited: Option<std::ffi::OsString>) -> std::ffi::OsString {
    let mut dirs: Vec<PathBuf> = Vec::new();
    for d in prefix {
        if d.is_dir() && !dirs.contains(d) {
            dirs.push(d.clone());
        }
    }
    if let Some(path) = inherited {
        dirs.extend(std::env::split_paths(&path));
    }
    std::env::join_paths(dirs).unwrap_or_default()
}

/// The PATH the provision script runs with. A Finder-launched app inherits only `/usr/bin:/bin:…`, so the
/// installers' folders (Homebrew, `/usr/local/bin`, the CLIs' own `.local/bin`) always come first. On Windows,
/// Git for Windows' `bin` and `usr\bin` come first so a plain `bash` is Git Bash, never `System32\bash.exe`
/// (WSL), then the npm and `.local` installer folders.
pub(super) fn provision_path() -> std::ffi::OsString {
    let mut path = prepend_path(&provision_prefix(), std::env::var_os("PATH"));
    // Last: a tool the person installed while the app was open (Windows only, empty elsewhere).
    let now = crate::driver::current_path_dirs();
    if !now.is_empty() {
        path = std::env::join_paths(std::env::split_paths(&path).chain(now)).unwrap_or(path);
    }
    path
}

/// The folders [`provision_path`] puts first, before the inherited PATH.
fn provision_prefix() -> Vec<PathBuf> {
    let mut prefix: Vec<PathBuf> = Vec::new();
    if cfg!(windows) {
        prefix.extend(crate::terminal::git_dirs());
        if let Some(p) = std::env::var_os("APPDATA") {
            prefix.push(PathBuf::from(p).join("npm"));
        }
    }
    if let Some(h) = dirs::home_dir() {
        prefix.push(h.join(".local").join("bin"));
    }
    prefix.extend(crate::driver::unix_tool_dirs());
    prefix
}

/// The `node` binary, if there is one.
pub(super) fn find_node() -> Option<PathBuf> {
    let exe = if cfg!(windows) { "node.exe" } else { "node" };
    node_dirs()
        .into_iter()
        .map(|d| d.join(exe))
        .find(|p| p.is_file())
}
