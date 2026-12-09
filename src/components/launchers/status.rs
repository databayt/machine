use std::{fs, path::{Path, PathBuf}};

use super::{
    block::{self, Launcher, Shell},
    catalog::load_launchers,
    types::{LauncherRow, LaunchersView},
};

pub(super) fn shell() -> Shell {
    if cfg!(windows) { Shell::PowerShell } else { Shell::Posix }
}

/// The files the block lives in: the rc files that exist, else the one a new terminal reads.
pub(super) fn targets(home: &Path, shell: Shell, documents: Option<&Path>) -> Vec<PathBuf> {
    let candidates: Vec<PathBuf> = match shell {
        Shell::Posix => vec![home.join(".zshrc"), home.join(".bashrc")],
        Shell::PowerShell => {
            let docs = documents.map_or_else(|| home.join("Documents"), Path::to_path_buf);
            vec![
                docs.join("PowerShell/Microsoft.PowerShell_profile.ps1"),
                docs.join("WindowsPowerShell/Microsoft.PowerShell_profile.ps1"),
            ]
        }
    };
    let existing: Vec<PathBuf> = candidates.iter().filter(|p| p.is_file()).cloned().collect();
    if !existing.is_empty() {
        return existing;
    }
    let first = match shell {
        Shell::Posix if cfg!(target_os = "macos") => candidates[0].clone(),
        Shell::Posix => candidates[1].clone(),
        Shell::PowerShell => candidates[0].clone(),
    };
    vec![first]
}

pub(super) fn real_targets() -> Vec<PathBuf> {
    let home = dirs::home_dir().unwrap_or_default();
    targets(&home, shell(), dirs::document_dir().as_deref())
}

/// The view for `files`, read as `shell` blocks. The shell is a parameter, not `shell()`, because the
/// files were written in the shell they belong to: a test that writes `.zshrc` files must read them
/// as Posix on every host, and the real call passes the host's own shell.
pub(super) fn status_with(launchers: &[Launcher], files: &[PathBuf], shell: Shell, installed: impl Fn(&str) -> bool) -> LaunchersView {
    let enabled: Vec<String> = files
        .iter()
        .filter_map(|f| fs::read_to_string(f).ok())
        .flat_map(|t| block::enabled_in(&t, launchers, shell))
        .collect();
    LaunchersView {
        found: true,
        rows: launchers
            .iter()
            .map(|l| LauncherRow {
                id: l.id.clone(),
                name: l.name.clone(),
                command: l.command(),
                bypass: l.bypass,
                bypass_note: l.bypass_note.clone(),
                installed: installed(&l.bin),
                enabled: enabled.contains(&l.id),
                needs: l.needs.clone(),
            })
            .collect(),
        files: files.iter().map(|f| f.display().to_string()).collect(),
    }
}

fn installed(bin: &str) -> bool {
    crate::driver::find_binary(bin, &crate::driver::search_dirs()).is_some()
}

pub(super) fn view_now() -> LaunchersView {
    match load_launchers() {
        Ok(l) => status_with(&l, &real_targets(), shell(), installed),
        Err(_) => LaunchersView {
            found: false,
            rows: Vec::new(),
            files: Vec::new(),
        },
    }
}
