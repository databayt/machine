use super::{
    gh_args::{MAX_ISSUES, valid_login, valid_repo},
    gh_types::{Issue, Person, RawIssue, RawRepo},
    page::painted,
};

pub(super) fn person(login: String) -> Option<Person> {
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
                labels: r.labels.iter().map(|l| l.name.clone()).collect(),
                label_colors: r.labels.into_iter().map(|l| painted(l.name, &l.color)).collect(),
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
pub(super) fn reason_of(stderr: &str) -> String {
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
