//! Where a secret lands: the OS keychain, file `<name>` under account `kun`. The value goes over stdin
//! (`security -i`) on macOS, never argv, so `ps` cannot see it; the keyring crate elsewhere.

use super::config::ACCOUNT;

pub(super) trait Store: Send + Sync {
    /// Writes (or replaces) the item. The error is a sentence that never contains the value.
    fn set(&self, name: &str, value: &str) -> Result<(), String>;
}

pub(super) struct OsStore;

#[cfg(target_os = "macos")]
impl Store for OsStore {
    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        use std::{
            io::Write as _,
            process::{Command, Stdio},
        };
        let quote = |s: &str| format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""));
        let mut child = crate::quiet::hidden(Command::new("/usr/bin/security"))
            .arg("-i")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("could not start the keychain tool: {e}"))?;
        let mut line = format!("add-generic-password -U -s {} -a {} -w {}\n", quote(name), quote(ACCOUNT), quote(value));
        let wrote = child.stdin.take().ok_or("no stdin").map_err(str::to_owned).and_then(|mut stdin| stdin.write_all(line.as_bytes()).map_err(|e| e.to_string()));
        super::wipe(std::mem::take(&mut line));
        wrote?;
        let out = child.wait_with_output().map_err(|e| e.to_string())?;
        // security's own words are not forwarded: nothing from a command that held the value leaves this function.
        if out.status.success() && out.stderr.iter().all(u8::is_ascii_whitespace) {
            Ok(())
        } else {
            Err("the keychain refused the write (it may be locked, or the prompt was declined)".to_owned())
        }
    }
}

#[cfg(not(target_os = "macos"))]
impl Store for OsStore {
    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        keyring::Entry::new(name, ACCOUNT).and_then(|e| e.set_password(value)).map_err(|_| "the OS credential store refused the write".to_owned())
    }
}
