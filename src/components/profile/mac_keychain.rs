//! On macOS the Keychain is reached through `/usr/bin/security`, not the keyring crate.
//! Our binaries carry no Team ID (dev: self-signed; release: ad hoc), so "Always Allow"
//! files the app under a `cdhash:` partition that every rebuild or update invalidates: the
//! prompt came back after each `tauri dev` rebuild and each Kun.app update. `security` sits in
//! the stable `apple-tool:` partition, so one Always Allow lasts (databayt/machine#24, #25).

use std::io::Write;
use std::process::{Command, Stdio};

const NOT_FOUND: i32 = 44;

fn quote(s: &str) -> String {
    format!("\"{}\"", s.replace('\\', "\\\\").replace('"', "\\\""))
}

/// The value from `find-generic-password -g`'s stderr line: `password: "plain"`, or
/// `password: 0x<hex>  "…"` when any byte is outside printable ASCII, or empty.
pub(super) fn parse(stderr: &str) -> Option<String> {
    let rest = stderr.lines().find_map(|l| l.strip_prefix("password:"))?.trim_start();
    if let Some(hex) = rest.strip_prefix("0x") {
        let hex = hex.split_whitespace().next().unwrap_or("");
        let bytes: Option<Vec<u8>> = (0..hex.len())
            .step_by(2)
            .map(|i| hex.get(i..i + 2).and_then(|b| u8::from_str_radix(b, 16).ok()))
            .collect();
        return bytes.and_then(|b| String::from_utf8(b).ok());
    }
    let rest = rest.trim_end();
    Some(rest.strip_prefix('"').and_then(|r| r.strip_suffix('"')).unwrap_or(rest).to_owned())
}

pub(super) fn set(service: &str, account: &str, value: &str) -> Result<(), String> {
    // The value goes over stdin (`security -i`), never argv, so `ps` cannot see it.
    let mut child = crate::quiet::hidden(Command::new("/usr/bin/security"))
        .arg("-i")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let line = format!(
        "add-generic-password -U -s {} -a {} -w {}\n",
        quote(service),
        quote(account),
        quote(value)
    );
    child.stdin.take().ok_or("no stdin")?.write_all(line.as_bytes()).map_err(|e| e.to_string())?;
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    let err = String::from_utf8_lossy(&out.stderr);
    if out.status.success() && err.trim().is_empty() {
        Ok(())
    } else {
        Err(format!("keychain write failed: {}", err.trim()))
    }
}

pub(super) fn get(service: &str, account: &str) -> Result<Option<String>, String> {
    let out = crate::quiet::hidden(Command::new("/usr/bin/security"))
        .args(["find-generic-password", "-s", service, "-a", account, "-g"])
        .stdout(Stdio::null())
        .output()
        .map_err(|e| e.to_string())?;
    match out.status.code() {
        Some(0) => parse(&String::from_utf8_lossy(&out.stderr))
            .map(Some)
            .ok_or_else(|| "keychain read: unreadable value".to_owned()),
        Some(NOT_FOUND) => Ok(None),
        _ => Err(format!("keychain read failed: {}", String::from_utf8_lossy(&out.stderr).trim())),
    }
}

pub(super) fn delete(service: &str, account: &str) -> Result<(), String> {
    let out = crate::quiet::hidden(Command::new("/usr/bin/security"))
        .args(["delete-generic-password", "-s", service, "-a", account])
        .output()
        .map_err(|e| e.to_string())?;
    match out.status.code() {
        Some(0 | NOT_FOUND) => Ok(()),
        _ => Err(format!("keychain delete failed: {}", String::from_utf8_lossy(&out.stderr).trim())),
    }
}
