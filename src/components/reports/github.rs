//! What the judge asks of `gh` and of `node`: argv only, never a shell. Reading goes through the needs feature's one `gh` runner
//! (hidden window, timeout, no prompts). The writes are built here as plain argv lists so a test can read them.

use std::{process::Stdio, time::Duration};

use serde::Deserialize;
use tokio::process::Command;

use super::{
    config::OWNER,
    types::Issue,
};

const NODE_TIMEOUT: Duration = Duration::from_secs(90);

/// # Errors
/// What `gh` said, or why it could not run.
pub async fn gh(args: &[String]) -> Result<String, String> {
    crate::needs::gh(args).await
}

fn s(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|p| (*p).to_owned()).collect()
}

/// `gh search issues` for one repo's open `report` issues.
#[must_use]
pub fn search_args(repo: &str) -> Vec<String> {
    s(&["search", "issues", "--repo", &format!("{OWNER}/{repo}"), "--state", "open", "--label", "report", "--limit", "50", "--json", "number,title,body,labels,repository,updatedAt,url"])
}

#[derive(Deserialize)]
struct Raw {
    number: u32,
    title: String,
    #[serde(default)]
    body: String,
    #[serde(default)]
    labels: Vec<RawLabel>,
    #[serde(default)]
    url: String,
    #[serde(rename = "updatedAt", default)]
    updated_at: String,
    repository: RawRepo,
}

#[derive(Deserialize)]
struct RawLabel {
    name: String,
}

#[derive(Deserialize)]
struct RawRepo {
    name: Option<String>,
    #[serde(rename = "nameWithOwner")]
    name_with_owner: Option<String>,
}

/// The issues in one search answer, those of `repo` only.
///
/// # Errors
/// When `gh` answered something that is not the search JSON.
pub fn parse_issues(json: &str, repo: &str) -> Result<Vec<Issue>, String> {
    let rows: Vec<Raw> = serde_json::from_str(json).map_err(|e| format!("gh answered something unexpected: {e}"))?;
    Ok(rows
        .into_iter()
        .filter_map(|r| {
            let name = r.repository.name.or_else(|| r.repository.name_with_owner.map(|n| n.rsplit('/').next().unwrap_or_default().to_owned()))?;
            (name == repo).then(|| Issue {
                repo: name,
                number: r.number,
                title: r.title,
                body: r.body,
                labels: r.labels.into_iter().map(|l| l.name).collect(),
                url: r.url,
                updated_at: r.updated_at,
            })
        })
        .collect())
}

/// The open `report` issues of the given repos. A repo that cannot be read is named in the second part.
pub async fn open_reports(repos: &[String]) -> (Vec<Issue>, Vec<String>) {
    let mut all = Vec::new();
    let mut errors = Vec::new();
    for repo in repos {
        match gh(&search_args(repo)).await.and_then(|j| parse_issues(&j, repo)) {
            Ok(mut v) => all.append(&mut v),
            Err(e) => errors.push(format!("{repo}: {e}")),
        }
    }
    (all, errors)
}

/// The signed-in `gh` login, when it is a login.
///
/// # Errors
/// Why `gh` gave no login.
pub async fn login() -> Result<String, String> {
    let l = gh(&s(&["api", "user", "--jq", ".login"])).await?.trim().to_owned();
    if crate::needs::valid_login(&l) { Ok(l) } else { Err("gh answered no login".into()) }
}

/// `gh label create <name> --force`: idempotent.
#[must_use]
pub fn label_args(repo: &str, name: &str, color: &str) -> Vec<String> {
    s(&["label", "create", name, "--repo", &format!("{OWNER}/{repo}"), "--force", "--color", color])
}

/// `gh issue edit` that adds (and maybe removes) labels.
#[must_use]
pub fn edit_args(repo: &str, number: u32, add: &[String], remove: &[&str]) -> Vec<String> {
    let mut a = s(&["issue", "edit", &number.to_string(), "--repo", &format!("{OWNER}/{repo}")]);
    if !add.is_empty() {
        a.extend(s(&["--add-label", &add.join(",")]));
    }
    if !remove.is_empty() {
        a.extend(s(&["--remove-label", &remove.join(",")]));
    }
    a
}

#[must_use]
pub fn comment_args(repo: &str, number: u32, body: &str) -> Vec<String> {
    s(&["issue", "comment", &number.to_string(), "--repo", &format!("{OWNER}/{repo}"), "--body", body])
}

#[must_use]
pub fn close_args(repo: &str, number: u32, body: &str) -> Vec<String> {
    s(&["issue", "close", &number.to_string(), "--repo", &format!("{OWNER}/{repo}"), "--reason", "not planned", "--comment", body])
}

/// Runs `node <script> <args>` and returns its first line. The script's path is the engine's, never from the report.
///
/// # Errors
/// The script's first error line, or why it could not run.
pub async fn node(script: &std::path::Path, args: &[String]) -> Result<String, String> {
    let dirs = crate::driver::search_dirs();
    let bin = crate::driver::find_binary("node", &dirs).ok_or_else(|| "node is not installed".to_owned())?;
    let mut cmd = crate::quiet::hidden(Command::new(bin));
    // The scripts read the engine's files; a Finder-launched app starts in `/`, so run from the kun checkout.
    if let Some(root) = script.ancestors().nth(4).filter(|r| r.is_dir()) {
        cmd.current_dir(root);
    }
    cmd.env("PATH", crate::driver::run_path(&dirs)).kill_on_drop(true).arg(script).args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let out = tokio::time::timeout(NODE_TIMEOUT, cmd.output()).await.map_err(|_| "dispatch took too long".to_owned())?.map_err(|e| format!("node could not start: {e}"))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).lines().next().unwrap_or_default().trim().to_owned())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).lines().next().unwrap_or("dispatch failed").trim().to_owned())
    }
}
