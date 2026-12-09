use std::{fs, path::Path, time::Duration};

use serde::Serialize;
use serde_json::Value;

use super::{
    config::{QUICK_OUTPUT_CAP, QUICK_TIMEOUT},
    health,
    paths::{kun_dir, valid_name},
    station_args::valid_formula_id,
    types::PackError,
};

/// What a quick action's script did: `ok` is exit code 0; `output` is its stdout and stderr, capped.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct QuickRun {
    pub ok: bool,
    pub output: String,
}

/// The `exec.argv` of the quick action `id` in a pack's JSON; none when the action, `exec` or
/// `argv` is missing, or any argv entry is not a string.
#[must_use]
pub fn quick_exec_argv(pack_json: &str, dept: &str, id: &str) -> Option<Vec<String>> {
    let v: Value = serde_json::from_str(pack_json).ok()?;
    // The id the board gives it: its own `id`, else `quick.<department>.<index>` (station.mjs does the same).
    let action = v.get("quickActions")?.as_array()?.iter().enumerate().find(|(i, q)| {
        q.get("id").and_then(Value::as_str).map_or_else(|| format!("quick.{dept}.{i}") == id, |own| own == id)
    })?.1;
    let argv = action.get("exec")?.get("argv")?.as_array()?;
    argv.iter().map(|a| a.as_str().map(str::to_owned)).collect()
}

/// The same rule as kun's `station.mjs` `argvAllowed`: `node`, then a `.mjs` script that resolves
/// (after `~/` expansion, no `..`, symlinks followed) inside kun's checkout or `~/.claude`.
/// Returns the argv with the script canonical.
///
/// # Errors
/// A message when the argv is not allowed.
pub fn quick_argv_checked(argv: &[String], home: &Path, kun: &Path) -> Result<Vec<String>, String> {
    let Some(script) = argv.get(1) else {
        return Err("the command needs `node` and a script".to_owned());
    };
    if Path::new(script).extension().is_none_or(|e| e != "mjs") {
        return Err("the script must be a .mjs file".to_owned());
    }
    if Path::new(script).components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err("the script path may not contain `..`".to_owned());
    }
    health::safe_argv_under(argv, home, &[kun.to_path_buf(), home.join(".claude")])
}

/// `stdout` then `stderr`, cut to [`QUICK_OUTPUT_CAP`] bytes on a character boundary.
#[must_use]
pub fn cap_output(stdout: &str, stderr: &str) -> String {
    let mut s = String::from(stdout.trim_end());
    let err = stderr.trim_end();
    if !err.is_empty() {
        if !s.is_empty() {
            s.push('\n');
        }
        s.push_str(err);
    }
    if s.len() > QUICK_OUTPUT_CAP {
        let mut end = QUICK_OUTPUT_CAP;
        while !s.is_char_boundary(end) {
            end -= 1;
        }
        s.truncate(end);
    }
    s
}

/// Runs `argv` (already checked) with no shell in `cwd`; never takes anything from the webview.
async fn run_quick_argv(argv: &[String], cwd: &Path, timeout: Duration) -> Result<QuickRun, String> {
    let dirs = crate::driver::search_dirs();
    let node = dirs
        .iter()
        .map(|d| d.join("node"))
        .find(|p| p.is_file())
        .ok_or_else(|| "node was not found on this computer".to_owned())?;
    let mut cmd = crate::quiet::hidden(tokio::process::Command::new(node));
    cmd.args(&argv[1..])
        .current_dir(cwd)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true);
    if let Ok(path) = std::env::join_paths(&dirs) {
        cmd.env("PATH", path);
    }
    let out = tokio::time::timeout(timeout, cmd.output())
        .await
        .map_err(|_| format!("the action timed out after {} s", timeout.as_secs()))?
        .map_err(|e| format!("could not run the action: {e}"))?;
    Ok(QuickRun {
        ok: out.status.success(),
        output: cap_output(&String::from_utf8_lossy(&out.stdout), &String::from_utf8_lossy(&out.stderr)),
    })
}

/// Runs the quick action `id` of `dept` (its `exec.argv` from the pack, never from the caller).
/// The working folder is the repo's checkout when it is known and present, else the home folder.
///
/// # Errors
/// A message when the department or id is bad, the action has no `exec`, its argv is not allowed
/// or the script cannot start.
pub async fn run_quick(dept: &str, repo: Option<&str>, id: &str) -> Result<QuickRun, PackError> {
    if !valid_name(dept) {
        return Err(PackError::BadName);
    }
    if !valid_formula_id(id) {
        return Err(PackError::Station("action id is invalid".to_owned()));
    }
    let kun = kun_dir()?;
    let home = dirs::home_dir().ok_or(PackError::NoHome)?;
    let raw = fs::read_to_string(kun.join("departments").join(dept).join("pack.json"))
        .map_err(|_| PackError::Station("the department has no pack".to_owned()))?;
    let argv = quick_exec_argv(&raw, dept, id).ok_or_else(|| PackError::Station(format!("`{id}` is not a runnable action")))?;
    let argv = quick_argv_checked(&argv, &home, &kun).map_err(PackError::Station)?;
    let cwd = repo
        .filter(|r| valid_name(r))
        .and_then(|r| crate::repos::repos_root().ok().map(|root| root.join(r)))
        .filter(|p| p.is_dir())
        .unwrap_or(home);
    run_quick_argv(&argv, &cwd, QUICK_TIMEOUT).await.map_err(PackError::Station)
}
