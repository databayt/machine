use std::{io::Read, path::PathBuf, process::{Command, Stdio}, sync::mpsc, time::Duration};

use super::resource_types::Os;

/// How this module touches the machine: run a command, list the Drive folders.
pub trait Probe {
    fn os(&self) -> Os;
    /// stdout of the command, or `None` when it is missing, fails, or outlives `timeout`.
    fn run(&self, program: &str, args: &[&str], timeout: Duration) -> Option<String>;
    /// `~/Library/CloudStorage/GoogleDrive-*` (macOS).
    fn drive_dirs(&self) -> Vec<PathBuf>;
    /// The Drive app is installed even when nobody signed in yet.
    fn drive_app(&self) -> bool;
}

pub struct RealProbe;

impl Probe for RealProbe {
    fn os(&self) -> Os {
        if cfg!(target_os = "macos") {
            Os::Mac
        } else if cfg!(windows) {
            Os::Windows
        } else {
            Os::Other
        }
    }

    fn run(&self, program: &str, args: &[&str], timeout: Duration) -> Option<String> {
        let mut cmd = crate::quiet::hidden(Command::new(program));
        cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        let mut child = cmd.spawn().ok()?;
        let mut out = child.stdout.take()?;
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            let mut s = String::new();
            let _ = out.read_to_string(&mut s);
            let _ = tx.send(s);
        });
        if let Ok(s) = rx.recv_timeout(timeout) {
            let ok = child.wait().is_ok_and(|st| st.success());
            ok.then_some(s)
        } else {
            let _ = child.kill();
            let _ = child.wait();
            None
        }
    }

    fn drive_dirs(&self) -> Vec<PathBuf> {
        let Some(root) = dirs::home_dir().map(|h| h.join("Library/CloudStorage")) else {
            return Vec::new();
        };
        let mut out: Vec<PathBuf> = std::fs::read_dir(root)
            .into_iter()
            .flatten()
            .filter_map(Result::ok)
            .map(|e| e.path())
            .filter(|p| p.file_name().is_some_and(|n| n.to_string_lossy().starts_with("GoogleDrive-")))
            .collect();
        out.sort();
        out
    }

    fn drive_app(&self) -> bool {
        match self.os() {
            Os::Mac => std::path::Path::new("/Applications/Google Drive.app").exists(),
            Os::Windows => std::path::Path::new(r"C:\Program Files\Google\Drive File Stream").exists(),
            Os::Other => false,
        }
    }
}

pub(super) fn ps(p: &impl Probe, script: &str, timeout: Duration) -> Option<String> {
    p.run("powershell", &["-NoProfile", "-NonInteractive", "-Command", script], timeout)
}
