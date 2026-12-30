//! An open item as an issue, through kun's one door for issues (`scripts/issues/ensure.mjs`): it labels the issue, refuses
//! text that must not be public, and returns the issue that is already there instead of a second one.

use std::process::Stdio;

use serde_json::Value;
use tokio::process::Command;

use super::{
    block::clean,
    config::FILE_TIMEOUT,
    types::{EndingError, Filed, Owner},
};

/// The people of `departments/team.json`, by name. Pure.
#[must_use]
pub fn owners_of(json: &str) -> Vec<Owner> {
    let doc: Value = serde_json::from_str(json).unwrap_or_default();
    let text = |p: &Value, k: &str| p[k].as_str().filter(|s| !s.is_empty()).map(str::to_owned);
    let people = doc["people"].as_array().into_iter().flatten();
    let mut out: Vec<Owner> = people.filter_map(|p| Some(Owner { login: text(p, "login")?, name: text(p, "name")? })).collect();
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out
}

/// The issue's text: what is left, and where it came from. Nothing else of the chat is in it. Pure.
pub(super) fn body(item: &str) -> String {
    format!("## Outcome\n{item}\n\n## Acceptance\n- [ ] {item}\n\nLeft open at the end of a chat in the Kun app.")
}

/// The script's arguments, or why the input is refused. Pure.
pub(super) fn args(title: &str, repo: &str, owner: &str, item: &str) -> Result<Vec<String>, EndingError> {
    let title = clean(title).ok_or(EndingError::Invalid("the issue needs a title"))?;
    if !crate::pack::valid_name(repo) {
        return Err(EndingError::Invalid("that is not a repo name"));
    }
    if owner.is_empty() || !owner.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')) || owner.starts_with('-') {
        return Err(EndingError::Invalid("that is not a person on the team"));
    }
    // `--x=…` would be read as a flag's value by the script; a title is always its own argument after its flag.
    Ok(["--repo", repo, "--title", &title, "--type", "chore", "--for", owner, "--body", &body(item), "--json"].map(str::to_owned).to_vec())
}

/// The script's last JSON line. Pure.
pub(super) fn filed(stdout: &str) -> Option<Filed> {
    let v: Value = stdout.lines().rev().find_map(|l| serde_json::from_str(l.trim()).ok())?;
    let url = v["url"].as_str().filter(|u| u.starts_with("https://github.com/databayt/"))?;
    Some(Filed { url: url.to_owned(), existed: v["created"] == false })
}

/// Opens the issue, as the signed-in GitHub account. `args` are the script's own (`meeting` files its agreed tasks here too).
///
/// # Errors
/// When kun or node is not on this computer, or the script or GitHub refuses.
pub async fn file(args: Vec<String>) -> Result<Filed, EndingError> {
    let out = script("scripts/issues/ensure.mjs", args).await?;
    filed(&out).ok_or_else(|| EndingError::Failed("the issue script gave no address".to_owned()))
}

/// What one of kun's scripts printed; its last words of complaint when it failed.
///
/// # Errors
/// When kun or node is not on this computer, the script takes too long, or it fails.
pub async fn script(rel: &str, args: Vec<String>) -> Result<String, EndingError> {
    // These scripts write to databayt's repositories: never from an own space.
    if crate::space::own() {
        return Err(EndingError::NoScript);
    }
    let kun = crate::engine::kun_dir();
    let script = kun.join(rel);
    if !script.is_file() {
        return Err(EndingError::NoScript);
    }
    let dirs = crate::driver::search_dirs();
    let node = crate::driver::find_binary("node", &dirs).ok_or(EndingError::NoScript)?;
    let mut cmd = crate::quiet::hidden(Command::new(node));
    cmd.arg(script).args(args).current_dir(kun).env("PATH", crate::driver::run_path(&dirs)).env("NO_COLOR", "1").stdin(Stdio::null()).kill_on_drop(true);
    let out = tokio::time::timeout(FILE_TIMEOUT, cmd.output())
        .await
        .map_err(|_| EndingError::Failed("GitHub did not answer in time".to_owned()))?
        .map_err(|e| EndingError::Failed(e.to_string()))?;
    if out.status.success() {
        return Ok(String::from_utf8_lossy(&out.stdout).into_owned());
    }
    Err(EndingError::Failed(String::from_utf8_lossy(&out.stderr).lines().rev().find_map(clean).unwrap_or_else(|| "the script gave no reason".to_owned())))
}
