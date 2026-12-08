//! The open GitHub issues of the databayt org, through the `gh` command line the person is signed in
//! with. Three small jobs for the menu's banner: list (`issues`), assign to me (`take`), comment
//! (`reply`). Everything is passed to `gh` as argv, never through a shell, and every repo name and
//! issue number is checked first. A missing or signed-out `gh` is an empty list with a reason, never
//! a crash.

use std::{process::Stdio, time::Duration};

use serde::{Deserialize, Serialize};
use tokio::{io::AsyncWriteExt, process::Command};
use ts_rs::TS;

/// The org every issue lives in.
const OWNER: &str = "databayt";
/// How long one `gh` call may take.
const TIMEOUT: Duration = Duration::from_secs(20);
/// The most a comment may carry (GitHub's own limit is 65 536).
const MAX_BODY: usize = 60_000;
/// The most the banner cycles through.
const MAX_ISSUES: usize = 100;

/// One person on an issue.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Person {
    pub login: String,
    pub avatar: String,
}

/// One open issue, shaped for the banner.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub repo: String,
    pub number: u32,
    pub title: String,
    pub url: String,
    pub labels: Vec<String>,
    pub assignees: Vec<Person>,
    pub updated_at: String,
    pub body: String,
    /// Who opened it (none when GitHub's account is gone or not a valid login).
    pub author: Option<Person>,
    pub created_at: String,
    /// GitHub's `authorAssociation`: OWNER, MEMBER, CONTRIBUTOR, NONE …
    pub author_association: String,
}

/// What `issues` answers: the list, and why it is empty when `gh` could not say.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct IssuesView {
    pub issues: Vec<Issue>,
    pub reason: Option<String>,
}

#[derive(Debug, thiserror::Error)]
pub enum IssueError {
    #[error("{0}")]
    Invalid(&'static str),
    #[error("{0}")]
    Gh(String),
}

impl Serialize for IssueError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

#[derive(Deserialize)]
struct RawRepo {
    name: Option<String>,
    #[serde(rename = "nameWithOwner")]
    name_with_owner: Option<String>,
}

#[derive(Deserialize)]
struct RawLabel {
    name: String,
}

#[derive(Deserialize)]
struct RawPerson {
    login: String,
}

#[derive(Deserialize)]
struct Assigned {
    assignees: Vec<RawPerson>,
}

#[derive(Deserialize)]
struct RawIssue {
    number: u32,
    #[serde(default)]
    title: String,
    #[serde(default)]
    url: String,
    repository: Option<RawRepo>,
    #[serde(default)]
    labels: Vec<RawLabel>,
    #[serde(default)]
    assignees: Vec<RawPerson>,
    #[serde(default, rename = "updatedAt")]
    updated_at: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    author: Option<RawPerson>,
    #[serde(default, rename = "createdAt")]
    created_at: String,
    #[serde(default, rename = "authorAssociation")]
    author_association: String,
}

/// A GitHub repository name: letters, digits, `.`, `_`, `-`; never empty, never a flag, never `.`/`..`.
#[must_use]
pub fn valid_repo(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 100
        && !name.starts_with('-')
        && name != "."
        && name != ".."
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
}

/// A GitHub login: letters, digits and hyphens (the bot suffix `[bot]` is not one a person has).
fn valid_login(login: &str) -> bool {
    !login.is_empty()
        && login.len() <= 39
        && !login.starts_with('-')
        && login.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn person(login: String) -> Option<Person> {
    valid_login(&login).then(|| Person {
        avatar: format!("https://github.com/{login}.png?size=64"),
        login,
    })
}

fn repo_of(r: Option<RawRepo>) -> Option<String> {
    let r = r?;
    let name = r.name.or_else(|| {
        r.name_with_owner
            .and_then(|n| n.rsplit('/').next().map(str::to_owned))
    })?;
    valid_repo(&name).then_some(name)
}

/// Reads `gh search issues --json …` output. Rows that do not parse are dropped.
///
/// # Errors
/// When the output is not a JSON array.
pub fn parse(json: &str) -> Result<Vec<Issue>, String> {
    let raw: Vec<serde_json::Value> = serde_json::from_str(json).map_err(|e| e.to_string())?;
    Ok(raw
        .into_iter()
        .filter_map(|v| serde_json::from_value::<RawIssue>(v).ok())
        .filter_map(|r| {
            Some(Issue {
                repo: repo_of(r.repository)?,
                number: r.number,
                title: r.title,
                url: r.url,
                labels: r.labels.into_iter().map(|l| l.name).collect(),
                assignees: r
                    .assignees
                    .into_iter()
                    .filter_map(|p| person(p.login))
                    .collect(),
                updated_at: r.updated_at,
                body: r.body.unwrap_or_default(),
                author: r.author.and_then(|p| person(p.login)),
                created_at: r.created_at,
                author_association: r.author_association,
            })
        })
        .collect())
}

/// The department's issues first: only its repos (every repo when it names none), those whose labels
/// name the department ahead of the rest, then the most recently updated. `updated_at` is ISO 8601,
/// so it sorts as text.
#[must_use]
pub fn rank(mut issues: Vec<Issue>, repos: &[String], department: &str) -> Vec<Issue> {
    if !repos.is_empty() {
        issues.retain(|i| repos.contains(&i.repo));
    }
    let dept = department.to_lowercase();
    let hit =
        |i: &Issue| !dept.is_empty() && i.labels.iter().any(|l| l.to_lowercase().contains(&dept));
    issues.sort_by(|a, b| {
        hit(b)
            .cmp(&hit(a))
            .then_with(|| b.updated_at.cmp(&a.updated_at))
            .then_with(|| a.repo.cmp(&b.repo))
            .then_with(|| a.number.cmp(&b.number))
    });
    issues.truncate(MAX_ISSUES);
    issues
}

/// The reason line for a failed `gh` call: not installed, not signed in, or its own words.
fn reason_of(stderr: &str) -> String {
    let s = stderr.trim();
    if s.contains("auth login")
        || s.contains("not logged")
        || s.contains("GH_TOKEN")
        || s.contains("authentication")
    {
        "gh is not signed in".to_owned()
    } else if s.is_empty() {
        "gh failed".to_owned()
    } else {
        s.lines()
            .next()
            .unwrap_or("gh failed")
            .chars()
            .take(160)
            .collect()
    }
}

fn gh_command() -> Option<Command> {
    let dirs = crate::driver::search_dirs();
    let bin = crate::driver::find_binary("gh", &dirs)?;
    let mut cmd = crate::quiet::hidden(Command::new(bin));
    cmd.env("PATH", crate::driver::run_path(&dirs))
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .env("NO_COLOR", "1")
        .kill_on_drop(true)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    Some(cmd)
}

/// Runs `gh` with `args`, `stdin` piped in when given. Returns stdout, or the reason it failed.
async fn run(args: &[String], stdin: Option<&str>) -> Result<String, String> {
    let mut cmd = gh_command().ok_or_else(|| "gh is not installed".to_owned())?;
    cmd.args(args).stdin(if stdin.is_some() {
        Stdio::piped()
    } else {
        Stdio::null()
    });
    let work = async {
        let mut child = cmd
            .spawn()
            .map_err(|e| format!("gh could not start: {e}"))?;
        if let (Some(body), Some(mut pipe)) = (stdin, child.stdin.take()) {
            pipe.write_all(body.as_bytes())
                .await
                .map_err(|e| e.to_string())?;
            pipe.shutdown().await.map_err(|e| e.to_string())?;
        }
        child.wait_with_output().await.map_err(|e| e.to_string())
    };
    let out = tokio::time::timeout(TIMEOUT, work)
        .await
        .map_err(|_| "gh took too long".to_owned())??;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        Err(reason_of(&String::from_utf8_lossy(&out.stderr)))
    }
}

/// The label a department's issues carry (`dept:sales`), or `None` for "All" or a name that is not one
/// plain word: the name reaches `gh` as one argument, but only a clean one is worth searching for.
fn dept_label(department: &str) -> Option<String> {
    let d = department.trim().to_lowercase();
    let clean = !d.is_empty()
        && d.len() <= 40
        && d.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
        && !d.starts_with('-');
    clean.then(|| format!("dept:{d}"))
}

/// The argv of the search. With a department it is filtered by the `dept:<d>` label and reads more
/// rows (the filter is the server's, so the page is wider); with none it is the plain org search.
/// One repo narrows it on the server too, so its issues are never lost past the cap.
fn search_args(department: &str, repos: &[String]) -> Vec<String> {
    let label = dept_label(department);
    let mut args: Vec<String> = ["search", "issues", "--owner", OWNER, "--state", "open"]
        .map(str::to_owned)
        .to_vec();
    if let [repo] = repos {
        args.push("--repo".to_owned());
        args.push(format!("{OWNER}/{repo}"));
    }
    if let Some(l) = label.as_ref() {
        args.push("--label".to_owned());
        args.push(l.clone());
    }
    args.push("--limit".to_owned());
    args.push(if label.is_some() { "100" } else { "50" }.to_owned());
    args.push("--json".to_owned());
    args.push(
        "number,title,url,repository,labels,assignees,updatedAt,body,author,createdAt,authorAssociation"
            .to_owned(),
    );
    args
}

/// The marker kun's sprint and CEO generators put at the head of every issue they open.
const GENERATED_MARK: &str = "<!-- kun: task=";

/// True when the body carries a sprint task's kun line: `<!-- kun: task=…; …; weight=…; … -->`, the one
/// sprint.mjs writes for every task the sprint/CEO generator plans. An issue filed by hand through
/// ensure.mjs carries only `<!-- kun: task=<slug> -->` and is not generated.
#[must_use]
pub fn is_generated(body: &str) -> bool {
    body.match_indices(GENERATED_MARK).any(|(at, _)| {
        let rest = &body[at..];
        let line = rest.find("-->").map_or(rest, |end| &rest[..end]);
        line.contains("; weight=")
    })
}

/// The argv of the newest-first search for the generated issues of a lane: the department's
/// `dept:<d>` label and one repo narrow it on the server, so the lane's newest are never lost past the cap.
/// A name that is not clean never reaches `gh`.
fn generated_args(department: &str, repo: &str) -> Vec<String> {
    // `weight=` matched in the body: GitHub indexes the hidden kun line, so only sprint tasks come back and
    // hand-filed issues of the same label can never push them past the cap.
    let mut args: Vec<String> = ["search", "issues", "weight=", "--match", "body", "--owner", OWNER, "--state", "open", "--sort", "created", "--order", "desc"]
        .map(str::to_owned)
        .to_vec();
    if let Some(l) = dept_label(department) {
        args.push("--label".to_owned());
        args.push(l);
    }
    if valid_repo(repo) {
        args.push("--repo".to_owned());
        args.push(format!("{OWNER}/{repo}"));
    }
    args.push("--limit".to_owned());
    args.push(MAX_ISSUES.to_string());
    args.push("--json".to_owned());
    args.push(
        "number,title,url,repository,labels,assignees,updatedAt,body,author,createdAt,authorAssociation"
            .to_owned(),
    );
    args
}

/// The argv of `gh issue edit … --add-assignee @me`.
fn take_args(repo: &str, number: u32) -> Vec<String> {
    [
        "issue",
        "edit",
        &number.to_string(),
        "-R",
        &format!("{OWNER}/{repo}"),
        "--add-assignee",
        "@me",
    ]
    .map(str::to_owned)
    .to_vec()
}

/// The argv of `gh issue edit … --add-assignee <login>`; the login is one argument, validated by the caller.
fn assign_args(repo: &str, number: u32, login: &str) -> Vec<String> {
    [
        "issue",
        "edit",
        &number.to_string(),
        "-R",
        &format!("{OWNER}/{repo}"),
        "--add-assignee",
        login,
    ]
    .map(str::to_owned)
    .to_vec()
}

/// The argv of `gh api repos/<owner>/<repo>/assignees --paginate --jq …`: one login per line.
fn assignees_args(repo: &str) -> Vec<String> {
    [
        "api",
        &format!("repos/{OWNER}/{repo}/assignees"),
        "--paginate",
        "--jq",
        ".[].login",
    ]
    .map(str::to_owned)
    .to_vec()
}

/// The argv of `gh issue comment … --body-file -` (the body comes on stdin).
fn reply_args(repo: &str, number: u32) -> Vec<String> {
    [
        "issue",
        "comment",
        &number.to_string(),
        "-R",
        &format!("{OWNER}/{repo}"),
        "--body-file",
        "-",
    ]
    .map(str::to_owned)
    .to_vec()
}

fn check(repo: &str, number: u32) -> Result<(), IssueError> {
    if !valid_repo(repo) {
        return Err(IssueError::Invalid("repository name is invalid"));
    }
    if number == 0 {
        return Err(IssueError::Invalid("issue number is invalid"));
    }
    Ok(())
}

/// The open issues, ranked for the department. Never an error.
pub async fn issues(department: &str, repos: Option<Vec<String>>) -> IssuesView {
    let repos: Vec<String> = repos
        .unwrap_or_default()
        .into_iter()
        .filter(|r| valid_repo(r))
        .collect();
    match run(&search_args(department, &repos), None).await {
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

/// One hit of [`find_issue_by_text`].
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "tasks/types.ts")]
pub struct Found {
    pub url: String,
    pub title: String,
}

/// The argv of the "was it filed?" search: the text is one argument after `--`, so it can never be a flag.
fn find_args(text: &str, since: Option<&str>) -> Vec<String> {
    let mut a: Vec<String> = ["search", "issues", "--owner", OWNER, "--limit", "5", "--json", "url,title"]
        .map(str::to_owned)
        .to_vec();
    if let Some(day) = since {
        a.push("--created".to_owned());
        a.push(format!(">={day}"));
    }
    a.push("--".to_owned());
    a.push(text.to_owned());
    a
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
mod tests {
    use super::*;

    const SAMPLE: &str = r#"[
      {"number": 7, "title": "Fix login", "url": "https://github.com/databayt/hogwarts/issues/7",
       "repository": {"name": "hogwarts", "nameWithOwner": "databayt/hogwarts"},
       "labels": [{"name": "sales"}, {"name": "P1"}],
       "assignees": [{"login": "abdout"}, {"login": "bad login"}],
       "updatedAt": "2026-11-30T10:00:00Z", "body": null,
       "author": {"login": "osman"}, "createdAt": "2026-11-28T09:00:00Z", "authorAssociation": "MEMBER"},
      {"number": 3, "title": "Old", "url": "u", "repository": {"nameWithOwner": "databayt/kun"},
       "labels": [], "assignees": [], "updatedAt": "2026-10-01T10:00:00Z", "body": "text"},
      {"number": 9, "title": "Newer, other repo", "url": "u", "repository": {"name": "souq"},
       "labels": [], "assignees": [], "updatedAt": "2026-12-01T10:00:00Z", "body": ""},
      {"nope": true}
    ]"#;

    #[test]
    fn the_search_text_is_one_argument_after_the_flags() {
        let a = find_args("-rf hogwarts", Some("2026-12-02"));
        assert_eq!(a[a.len() - 2], "--");
        assert_eq!(a[a.len() - 1], "-rf hogwarts");
        assert!(a.contains(&">=2026-12-02".to_owned()));
    }

    #[test]
    fn parses_rows_and_drops_bad_ones() {
        let all = parse(SAMPLE).unwrap();
        assert_eq!(all.len(), 3);
        assert_eq!(all[0].repo, "hogwarts");
        assert_eq!(all[0].labels, ["sales", "P1"]);
        assert_eq!(
            all[0].assignees.len(),
            1,
            "a login with a space is not a login"
        );
        assert_eq!(
            all[0].assignees[0].avatar,
            "https://github.com/abdout.png?size=64"
        );
        assert_eq!(all[0].author.as_ref().unwrap().login, "osman");
        assert_eq!(all[0].created_at, "2026-11-28T09:00:00Z");
        assert_eq!(all[0].author_association, "MEMBER");
        assert!(all[1].author.is_none(), "a row without an author still parses");
        assert_eq!(all[1].author_association, "");
        assert_eq!(all[1].repo, "kun", "falls back to nameWithOwner");
        assert!(parse("not json").is_err());
    }

    #[test]
    fn ranks_the_departments_repos_labels_then_recency() {
        let all = parse(SAMPLE).unwrap();
        let repos = vec!["hogwarts".to_owned(), "kun".to_owned()];
        let out = rank(all.clone(), &repos, "sales");
        let order: Vec<_> = out.iter().map(|i| i.number).collect();
        assert_eq!(
            order,
            [7, 3],
            "souq is not the department's; the labelled issue leads"
        );
        let any = rank(all, &[], "");
        let order: Vec<_> = any.iter().map(|i| i.number).collect();
        assert_eq!(
            order,
            [9, 7, 3],
            "no repos named = every repo, newest first"
        );
    }

    #[test]
    fn names_and_numbers_are_checked_before_gh_sees_them() {
        assert!(valid_repo("hogwarts") && valid_repo("a.b_c-d"));
        for bad in ["", "-rf", "..", ".", "a/b", "a b", "a;b", "a$(x)", "x\n"] {
            assert!(!valid_repo(bad), "{bad:?}");
        }
        assert!(check("kun", 0).is_err());
        assert!(check("--repo", 1).is_err());
        assert!(check("kun", 5).is_ok());
    }

    #[test]
    fn the_argv_is_fixed_and_carries_values_as_single_arguments() {
        assert_eq!(
            take_args("kun", 12),
            [
                "issue",
                "edit",
                "12",
                "-R",
                "databayt/kun",
                "--add-assignee",
                "@me"
            ]
        );
        assert_eq!(
            reply_args("kun", 12),
            [
                "issue",
                "comment",
                "12",
                "-R",
                "databayt/kun",
                "--body-file",
                "-"
            ]
        );
        assert!(search_args("", &[]).contains(&"--owner".to_owned()));
    }

    #[test]
    fn a_department_filters_by_its_label_and_widens_the_page() {
        let all = search_args("", &[]);
        assert!(!all.contains(&"--label".to_owned()), "All keeps the plain search");
        let at = |a: &[String], k: &str| a.iter().position(|x| x == k).unwrap();
        assert_eq!(all[at(&all, "--limit") + 1], "50");

        let one = search_args("Sales", &["mkan".to_owned()]);
        assert!(one.contains(&format!("{OWNER}/mkan")), "one repo is asked of the server");
        let sales = search_args("Sales", &[]);
        assert_eq!(sales[at(&sales, "--label") + 1], "dept:sales");
        assert_eq!(sales[at(&sales, "--limit") + 1], "100");
        assert_eq!(sales.iter().filter(|a| *a == "--label").count(), 1);
        assert_eq!(sales.last(), all.last(), "the same fields either way");
    }

    #[test]
    fn a_department_that_is_not_one_word_is_not_a_filter() {
        assert_eq!(dept_label("video").as_deref(), Some("dept:video"));
        for bad in ["", "  ", "a b", "x:y", "--limit", "a\nb", "é"] {
            assert!(dept_label(bad).is_none(), "{bad:?}");
        }
        assert!(dept_label(&"a".repeat(41)).is_none());
    }

    #[test]
    fn assign_carries_the_login_as_one_argument() {
        assert_eq!(
            assign_args("kun", 12, "abdout"),
            [
                "issue",
                "edit",
                "12",
                "-R",
                "databayt/kun",
                "--add-assignee",
                "abdout"
            ]
        );
        assert_eq!(
            assignees_args("kun"),
            ["api", "repos/databayt/kun/assignees", "--paginate", "--jq", ".[].login"]
        );
    }

    #[test]
    fn a_login_is_strict() {
        assert!(valid_login("abdout") && valid_login("a-b-1") && valid_login(&"a".repeat(39)));
        for bad in ["", "-rf", "a b", "a;b", "a/b", "a[bot]", "x\n", "@me"] {
            assert!(!valid_login(bad), "{bad:?}");
        }
        assert!(!valid_login(&"a".repeat(40)));
    }

    #[test]
    fn a_failed_gh_says_why() {
        assert_eq!(
            reason_of("To get started with GitHub CLI, please run:  gh auth login"),
            "gh is not signed in"
        );
        assert_eq!(reason_of(""), "gh failed");
    }
    fn pair(a: &[String], x: &str, y: &str) -> bool {
        a.windows(2).any(|w| w[0] == x && w[1] == y)
    }

    #[test]
    fn generated_args_sort_newest_first() {
        let a = generated_args("", "");
        assert!(pair(&a, "--sort", "created") && pair(&a, "--order", "desc"));
        assert!(pair(&a, "weight=", "--match") && pair(&a, "--match", "body"), "only sprint tasks are searched");
        assert!(!a.iter().any(|x| x == "--label" || x == "--repo"));
    }

    #[test]
    fn generated_args_carry_the_lane() {
        let a = generated_args("video", "mkan");
        assert!(pair(&a, "--label", "dept:video"));
        assert!(pair(&a, "--repo", "databayt/mkan"));
        let only_dept = generated_args("video", "");
        assert!(pair(&only_dept, "--label", "dept:video") && !only_dept.iter().any(|x| x == "--repo"));
    }

    #[test]
    fn generated_args_drop_bad_names() {
        for bad in ["../x", "a b", "--limit", "-x", ".."] {
            let a = generated_args(bad, bad);
            assert!(!a.iter().any(|x| x == "--label" || x == "--repo"), "{bad}");
            assert!(!a.iter().any(|x| x.ends_with(&format!("/{bad}")) || x == &format!("dept:{bad}")), "{bad}");
        }
    }

    #[test]
    fn marker_decides_generated() {
        assert!(is_generated("Body\n<!-- kun: task=s3-gen-video-3; repos=; items=; after=; formula=; weight=2; due=; crm= -->"));
        assert!(!is_generated("<!-- kun: task=machine-issues-tab-simple-card -->\nfiled by hand through ensure.mjs"));
        assert!(!is_generated("<!-- kun: task=x -->\nweight=3 later in the body"));
        assert!(!is_generated("A human wrote this"));
        assert!(!is_generated("<!-- kun-toolkit: [] -->"));
    }
}
