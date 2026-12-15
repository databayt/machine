//! What the judge asks of `gh` and of `node`: argv only, never a shell. Reading goes through the needs feature's one `gh` runner
//! (hidden window, timeout, no prompts). The writes are built here as plain argv lists so a test can read them.

use serde::Deserialize;

use super::{
    config::OWNER,
    types::Issue,
};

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
    s(&["search", "issues", "--repo", &format!("{OWNER}/{repo}"), "--state", "open", "--label", "report", "--limit", "50", "--json", "number,title,body,labels,repository,updatedAt,createdAt,url"])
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
    #[serde(rename = "createdAt", default)]
    created_at: String,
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
                created_at: r.created_at,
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

/// `gh issue list` of every issue of a repo, open or closed, with the labels (the service's reports are not found by search).
#[must_use]
pub fn labels_args(repo: &str) -> Vec<String> {
    s(&["issue", "list", "--repo", &format!("{OWNER}/{repo}"), "--state", "all", "--limit", "500", "--json", "number,labels,state"])
}

/// What GitHub says of one issue: open or not, and its labels.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Info {
    pub open: bool,
    pub labels: Vec<String>,
}

/// The answer of [`labels_args`] (or of `gh issue view --json number,labels,state`, one object) by issue number.
///
/// # Errors
/// When `gh` answered something that is not that JSON.
pub fn parse_infos(json: &str) -> Result<std::collections::HashMap<u32, Info>, String> {
    #[derive(Deserialize)]
    struct Row {
        number: u32,
        #[serde(default)]
        state: String,
        #[serde(default)]
        labels: Vec<RawLabel>,
    }
    let value: serde_json::Value = serde_json::from_str(json).map_err(|e| format!("gh answered something unexpected: {e}"))?;
    let rows: Vec<Row> = match value {
        serde_json::Value::Array(_) => serde_json::from_value(value),
        one => serde_json::from_value(one).map(|r| vec![r]),
    }
    .map_err(|e| format!("gh answered something unexpected: {e}"))?;
    Ok(rows.into_iter().map(|r| (r.number, Info { open: r.state.eq_ignore_ascii_case("open"), labels: r.labels.into_iter().map(|l| l.name).collect() })).collect())
}

/// `gh issue view` for the state and labels of one issue.
#[must_use]
pub fn view_args(repo: &str, number: u32) -> Vec<String> {
    s(&["issue", "view", &number.to_string(), "--repo", &format!("{OWNER}/{repo}"), "--json", "number,labels,state"])
}

#[must_use]
pub fn reopen_args(repo: &str, number: u32) -> Vec<String> {
    s(&["issue", "reopen", &number.to_string(), "--repo", &format!("{OWNER}/{repo}")])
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
