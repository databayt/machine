//! Linux: apps. A running app is a process that owns a window (X11) or sits on the accessibility bus
//! (Wayland); its id is the desktop-file id of its executable (`org.gnome.gedit`), else the executable's file
//! name, and its name is the desktop entry's own. An installed app is a `.desktop` file. Starting one goes
//! through `gtk-launch`, then the entry's own program, never through a shell.

use std::{
    path::Path,
    process::{Command, Stdio},
};

use super::{
    backend::{AppInfo, BResult, BackendError},
    linux_desktop::{Entry, data_dirs, id_from_exe, name_from_program, parse, same_name},
};

/// The executable behind a process, as its file name.
#[must_use]
pub(super) fn program_of_pid(pid: u32) -> Option<String> {
    std::fs::read_link(format!("/proc/{pid}/exe")).ok().map(|p| id_from_exe(&p.to_string_lossy()))
}

/// Every installed application entry, from the XDG data folders (the user's own first).
#[must_use]
pub(super) fn entries() -> Vec<Entry> {
    let locale = std::env::var("LC_MESSAGES").or_else(|_| std::env::var("LANG")).unwrap_or_default();
    let home = std::env::var("HOME").ok();
    let dirs = data_dirs(home.as_deref(), std::env::var("XDG_DATA_HOME").ok().as_deref(), std::env::var("XDG_DATA_DIRS").ok().as_deref());
    let mut out: Vec<Entry> = Vec::new();
    for dir in dirs {
        let Ok(read) = std::fs::read_dir(&dir) else { continue };
        for file in read.flatten() {
            let path = file.path();
            if path.extension().is_none_or(|e| e != "desktop") {
                continue;
            }
            let (Some(id), Ok(text)) = (path.file_name().map(|n| n.to_string_lossy().into_owned()), std::fs::read_to_string(&path)) else { continue };
            if let Some(entry) = parse(&id, &text, &locale) && !out.iter().any(|e| e.id == entry.id) {
                out.push(entry);
            }
        }
    }
    out
}

/// The app that owns a process.
#[must_use]
pub(super) fn info_of(pid: u32, entries: &[Entry]) -> AppInfo {
    let program = program_of_pid(pid).unwrap_or_default();
    let is_self = pid == std::process::id();
    match entries.iter().find(|e| !program.is_empty() && e.program == program) {
        Some(e) => AppInfo { id: e.id.clone(), name: e.name.clone(), pid, is_self },
        None if program.is_empty() => AppInfo { id: format!("pid:{pid}"), name: format!("Process {pid}"), pid, is_self },
        None => AppInfo { id: program.clone(), name: name_from_program(&program), pid, is_self },
    }
}

/// An installed app by id or name, not running.
#[must_use]
pub(super) fn installed(query: &str, entries: &[Entry]) -> Option<AppInfo> {
    let q = query.trim();
    let q_id = q.trim_end_matches(".desktop");
    entries
        .iter()
        .filter(|e| !e.no_display)
        .find(|e| e.id == q_id)
        .or_else(|| entries.iter().filter(|e| !e.no_display).find(|e| same_name(&e.name, q)))
        .or_else(|| entries.iter().find(|e| e.program == q_id))
        .map(|e| AppInfo { id: e.id.clone(), name: e.name.clone(), pid: 0, is_self: false })
}

fn quiet(program: &str, args: &[&str]) -> Command {
    let mut c = Command::new(program);
    c.args(args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    c
}

/// Starts an app: `gtk-launch <id>`, else the entry's program, else `xdg-open` for a path.
///
/// # Errors
/// `NotFound` when nothing installed has that id, `Failed` when every way to start it fails.
pub(super) fn open(app: &AppInfo, entries: &[Entry]) -> BResult<()> {
    if matches!(quiet("gtk-launch", &[&app.id]).status(), Ok(s) if s.success()) {
        return Ok(());
    }
    let program = entries.iter().find(|e| e.id == app.id).map(|e| e.program.clone()).or_else(|| (!app.id.starts_with("pid:")).then(|| app.id.clone())).ok_or_else(|| BackendError::NotFound(format!("{} is not installed", app.name)))?;
    let started = if Path::new(&app.id).is_file() { quiet("xdg-open", &[&app.id]).spawn() } else { quiet(&program, &[]).spawn() };
    match started {
        Ok(mut child) => {
            // Reap it when it ends, so a long-lived app does not leave a zombie behind Kun.
            std::thread::spawn(move || {
                let _ = child.wait();
            });
            Ok(())
        }
        Err(e) => Err(BackendError::Failed(format!("{} did not open: {e}", app.name))),
    }
}
