//! A lock across processes: `tick.lock` holds the pid and the time it was taken. The app's loop and `Kun --reports-tick` both take
//! it, so two ticks never judge the same report. A lock is stale when its process is gone or it is older than ten minutes.

use std::{
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
};

/// A lock older than this is taken over whatever its pid says (a pid can be reused).
pub const STALE_AFTER: u64 = 600;

/// Held while a tick runs; the file goes when this is dropped.
#[derive(Debug)]
pub struct Guard {
    path: PathBuf,
}

impl Drop for Guard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

/// `(pid, taken_at)` of a lock file's text.
#[must_use]
pub fn parse(text: &str) -> Option<(u32, u64)> {
    let mut it = text.split_whitespace();
    Some((it.next()?.parse().ok()?, it.next()?.parse().ok()?))
}

/// Whether a lock held by `pid` since `taken_at` no longer stops anyone.
#[must_use]
pub const fn stale(pid_alive: bool, taken_at: u64, now: u64) -> bool {
    !pid_alive || now < taken_at || now - taken_at > STALE_AFTER
}

/// Whether a process with this id runs. Asked of the system's own tools (no unsafe code here).
#[must_use]
pub fn pid_alive(pid: u32) -> bool {
    if pid == std::process::id() {
        return true;
    }
    #[cfg(unix)]
    {
        crate::quiet::hidden(std::process::Command::new("kill"))
            .args(["-0", &pid.to_string()])
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status()
            .is_ok_and(|s| s.success())
    }
    #[cfg(windows)]
    {
        crate::quiet::hidden(std::process::Command::new("tasklist"))
            .args(["/FI", &format!("PID eq {pid}"), "/NH"])
            .stdin(std::process::Stdio::null())
            .output()
            .is_ok_and(|o| String::from_utf8_lossy(&o.stdout).split_whitespace().any(|w| w == pid.to_string()))
    }
}

/// Takes the lock at `path`, or `None` when a live tick holds it.
#[must_use]
pub fn acquire(path: &Path, now: u64) -> Option<Guard> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).ok()?;
    }
    for _ in 0..2 {
        match OpenOptions::new().write(true).create_new(true).open(path) {
            Ok(mut f) => {
                f.write_all(format!("{} {now}\n", std::process::id()).as_bytes()).ok()?;
                return Some(Guard { path: path.to_owned() });
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                let held = fs::read_to_string(path).ok().and_then(|t| parse(&t));
                // An unreadable lock is a half-written one: let the other process finish before taking it over.
                let Some((pid, at)) = held else {
                    if fs::metadata(path).and_then(|m| m.modified()).ok().and_then(|m| m.elapsed().ok()).is_some_and(|age| age.as_secs() > 5) {
                        let _ = fs::remove_file(path);
                        continue;
                    }
                    return None;
                };
                if !stale(pid_alive(pid), at, now) {
                    return None;
                }
                let _ = fs::remove_file(path);
            }
            Err(_) => return None,
        }
    }
    None
}
