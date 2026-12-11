//! The open GitHub issues of the databayt org, through the `gh` command line the person is signed in
//! with. Three small jobs for the menu's banner: list (`issues`), assign to me (`take`), comment
//! (`reply`). Everything is passed to `gh` as argv, never through a shell, and every repo name and
//! issue number is checked first. A missing or signed-out `gh` is an empty list with a reason, never
//! a crash.

use super::{
    gh_args::{
        OWNER, assign_args, assignees_args, find_args, generated_args, reply_args, search_args,
        take_args, valid_login,
    },
    gh_parse::person,
    gh_run::{MAX_BODY, check, run},
    gh_types::Assigned,
};

pub use super::{
    gh_args::{is_generated, valid_repo},
    gh_parse::{parse, rank},
    gh_types::{Found, Issue, IssueError, IssuesView, Person},
};

/// The open issues, ranked for the department. Never an error.
pub async fn issues(department: &str, sub: &str, repos: Option<Vec<String>>) -> IssuesView {
    let repos: Vec<String> = repos
        .unwrap_or_default()
        .into_iter()
        .filter(|r| valid_repo(r))
        .collect();
    match run(&search_args(department, sub, &repos), None).await {
        Err(reason) => IssuesView {
            issues: Vec::new(),
            reason: Some(reason),
        },
        Ok(json) => match parse(&json) {
            Ok(all) => IssuesView {
                issues: rank(all, &repos, department),
                reason: None,
            },
            Err(e) => IssuesView {
                issues: Vec::new(),
                reason: Some(format!("gh answered something unexpected: {e}")),
            },
        },
    }
}

/// The newest open issues the sprint/CEO generators opened for a lane (department + repo; either may
/// be empty), newest first.
///
/// # Errors
/// The reason `gh` gave, so a failure is never kept as "no issues".
pub async fn generated(department: &str, repo: &str) -> Result<IssuesView, String> {
    let json = run(&generated_args(department, repo), None).await?;
    let all = parse(&json).map_err(|e| format!("gh answered something unexpected: {e}"))?;
    Ok(IssuesView {
        issues: all.into_iter().filter(|i| is_generated(&i.body)).collect(),
        reason: None,
    })
}

/// Issues of the org that mention `text` (a film id, a plan title), created on or after `since` (`YYYY-MM-DD`)
/// when given. Used after an accepted plan to check the agent really filed the issue.
///
/// # Errors
/// When the text is empty or too long, `since` is not a date, or `gh` fails.
pub async fn find_issue_by_text(text: &str, since: Option<&str>) -> Result<Vec<Found>, IssueError> {
    let text = text.trim();
    if text.is_empty() || text.chars().count() > 200 {
        return Err(IssueError::Invalid("the search text must be 1 to 200 characters"));
    }
    if let Some(day) = since {
        let b = day.as_bytes();
        let ok = b.len() == 10
            && b.iter().enumerate().all(|(i, c)| if i == 4 || i == 7 { *c == b'-' } else { c.is_ascii_digit() });
        if !ok {
            return Err(IssueError::Invalid("the date must be YYYY-MM-DD"));
        }
    }
    let json = run(&find_args(text, since), None).await.map_err(IssueError::Gh)?;
    let rows: Vec<serde_json::Value> = serde_json::from_str(&json).map_err(|e| IssueError::Gh(e.to_string()))?;
    Ok(rows
        .into_iter()
        .filter_map(|v| {
            Some(Found { url: v.get("url")?.as_str()?.to_owned(), title: v.get("title")?.as_str()?.to_owned() })
        })
        .collect())
}

/// Assigns the issue to the signed-in GitHub account, and returns who is on it now.
///
/// # Errors
/// When the repo or number is invalid, or `gh` refuses.
pub async fn take(repo: &str, number: u32) -> Result<Vec<Person>, IssueError> {
    check(repo, number)?;
    run(&take_args(repo, number), None)
        .await
        .map_err(IssueError::Gh)?;
    assignees_of(repo, number).await
}

/// Assigns the issue to `login`, and returns who is on it now.
///
/// # Errors
/// When the repo, number or login is invalid, or `gh` refuses.
pub async fn assign(repo: &str, number: u32, login: &str) -> Result<Vec<Person>, IssueError> {
    check(repo, number)?;
    if !valid_login(login) {
        return Err(IssueError::Invalid("login is invalid"));
    }
    run(&assign_args(repo, number, login), None)
        .await
        .map_err(IssueError::Gh)?;
    assignees_of(repo, number).await
}

/// The users who can be assigned on `databayt/<repo>`, sorted by login.
///
/// # Errors
/// When the repo is invalid, or `gh` refuses.
pub async fn assignees(repo: &str) -> Result<Vec<Person>, IssueError> {
    if !valid_repo(repo) {
        return Err(IssueError::Invalid("repository name is invalid"));
    }
    let out = run(&assignees_args(repo), None)
        .await
        .map_err(IssueError::Gh)?;
    let mut logins: Vec<&str> = out.lines().map(str::trim).collect();
    logins.sort_unstable();
    logins.dedup();
    Ok(logins
        .into_iter()
        .filter_map(|l| person(l.to_owned()))
        .collect())
}

/// Reads back who is on the issue.
async fn assignees_of(repo: &str, number: u32) -> Result<Vec<Person>, IssueError> {
    let view = vec![
        "issue".to_owned(),
        "view".to_owned(),
        number.to_string(),
        "-R".to_owned(),
        format!("{OWNER}/{repo}"),
        "--json".to_owned(),
        "assignees".to_owned(),
    ];
    let json = run(&view, None).await.map_err(IssueError::Gh)?;
    let parsed: Assigned =
        serde_json::from_str(&json).map_err(|e| IssueError::Gh(e.to_string()))?;
    Ok(parsed
        .assignees
        .into_iter()
        .filter_map(|p| person(p.login))
        .collect())
}

/// Comments on the issue. The body goes to `gh` on stdin.
///
/// # Errors
/// When the repo, number or body is invalid, or `gh` refuses.
pub async fn reply(repo: &str, number: u32, body: &str) -> Result<(), IssueError> {
    check(repo, number)?;
    if body.trim().is_empty() {
        return Err(IssueError::Invalid("the reply is empty"));
    }
    if body.len() > MAX_BODY {
        return Err(IssueError::Invalid("the reply is too long"));
    }
    run(&reply_args(repo, number), Some(body))
        .await
        .map(|_| ())
        .map_err(IssueError::Gh)
}

#[cfg(test)]
#[path = "ghissues_test.rs"]
mod tests;
