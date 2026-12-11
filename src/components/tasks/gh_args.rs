/// The org every issue lives in.
pub(super) const OWNER: &str = "databayt";

/// The most the banner cycles through.
pub(super) const MAX_ISSUES: usize = 100;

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
pub(super) fn valid_login(login: &str) -> bool {
    !login.is_empty()
        && login.len() <= 39
        && !login.starts_with('-')
        && login.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// The label a department's issues carry (`dept:sales`), or `None` for "All" or a name that is not one
/// plain word: the name reaches `gh` as one argument, but only a clean one is worth searching for.
pub(super) fn dept_label(department: &str) -> Option<String> {
    plain_word(department).map(|d| format!("dept:{d}"))
}

/// The label a sub-department's issues carry (`sub:leads`), under the same one-plain-word rule as `dept_label`.
pub(super) fn sub_label(sub: &str) -> Option<String> {
    plain_word(sub).map(|s| format!("sub:{s}"))
}

/// The trimmed lowercase word when it is one plain word (a-z, 0-9, `_`; at most 40; never a flag).
fn plain_word(raw: &str) -> Option<String> {
    let d = raw.trim().to_lowercase();
    let clean = !d.is_empty()
        && d.len() <= 40
        && d.chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
        && !d.starts_with('-');
    clean.then_some(d)
}

/// The argv of the search. With a department it is filtered by the `dept:<d>` label and reads more
/// rows (the filter is the server's, so the page is wider); with none it is the plain org search.
/// One repo narrows it on the server too, so its issues are never lost past the cap. A clean `sub` (with a
/// department label) adds a second `--label sub:<s>`, which `gh search` ANDs; an empty or unclean one adds nothing.
pub(super) fn search_args(department: &str, sub: &str, repos: &[String]) -> Vec<String> {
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
        if let Some(s) = sub_label(sub) {
            args.push("--label".to_owned());
            args.push(s);
        }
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
pub(super) fn generated_args(department: &str, repo: &str) -> Vec<String> {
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
pub(super) fn take_args(repo: &str, number: u32) -> Vec<String> {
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
pub(super) fn assign_args(repo: &str, number: u32, login: &str) -> Vec<String> {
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
pub(super) fn assignees_args(repo: &str) -> Vec<String> {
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
pub(super) fn reply_args(repo: &str, number: u32) -> Vec<String> {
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

/// The argv of the "was it filed?" search: the text is one argument after `--`, so it can never be a flag.
pub(super) fn find_args(text: &str, since: Option<&str>) -> Vec<String> {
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
