//! One issue as GitHub's own page shows it: the body, the timeline and the side list, in one read through the
//! `gh` the person is signed in with. Never cached: a private repository's image links live for minutes.

use serde_json::Value;

use super::{
    gh_args::OWNER,
    gh_run::{check, run},
    gh_types::IssueError,
    page_html::clean,
    page_types::{IssuePage, PageActor, PageCommit, PageItem, PageLabel, PageRef},
};

const QUERY: &str = include_str!("page.graphql");

/// The argv: the query and the repo are plain strings (`-f`), only the number is typed (`-F`).
fn args(repo: &str, number: u32) -> Vec<String> {
    ["api", "graphql", "-f", &format!("query={QUERY}"), "-f", &format!("owner={OWNER}"), "-f", &format!("repo={repo}"), "-F", &format!("number={number}")]
        .map(str::to_owned)
        .to_vec()
}

/// # Errors
/// When the repo or the number is not valid, `gh` fails, or there is no such issue.
pub(super) async fn read(repo: &str, number: u32) -> Result<IssuePage, IssueError> {
    check(repo, number)?;
    let json = run(&args(repo, number), None).await.map_err(IssueError::Gh)?;
    let answer: Value = serde_json::from_str(&json).map_err(|e| IssueError::Gh(e.to_string()))?;
    page(repo, &answer).ok_or_else(|| IssueError::Gh("GitHub has no such issue".to_owned()))
}

fn text(v: &Value, key: &str) -> String {
    v[key].as_str().unwrap_or_default().to_owned()
}

fn nodes(v: &Value) -> &[Value] {
    v["nodes"].as_array().map_or(&[], Vec::as_slice)
}

/// A deleted account is `ghost`, as GitHub writes it.
fn actor(v: &Value) -> PageActor {
    PageActor { login: v["login"].as_str().unwrap_or("ghost").to_owned(), avatar: text(v, "avatarUrl") }
}

fn label(v: &Value) -> PageLabel {
    painted(text(v, "name"), &text(v, "color"))
}

/// A label from its name and GitHub's bare hex; a colour that is not one falls back to GitHub's grey.
pub(super) fn painted(name: String, hex: &str) -> PageLabel {
    let hex = if hex.len() == 6 && hex.bytes().all(|b| b.is_ascii_hexdigit()) { hex } else { "ededed" };
    let part = |i: usize| u32::from_str_radix(&hex[i..i + 2], 16).unwrap_or(0);
    // Primer's rule: the perceived lightness against 0.453, in whole numbers.
    let light = part(0) * 2126 + part(2) * 7152 + part(4) * 722 > 4530 * 255;
    PageLabel { name, color: format!("#{hex}"), light }
}

fn reference(v: &Value, repo: &str) -> Option<PageRef> {
    Some(PageRef {
        repo: v["repository"]["name"].as_str().unwrap_or(repo).to_owned(),
        number: u32::try_from(v["number"].as_u64()?).ok()?,
        title: text(v, "title"),
        url: text(v, "url"),
        state: text(v, "state"),
    })
}

/// One timeline node as an item of its own; `None` for a kind the page does not draw.
fn item(v: &Value, repo: &str) -> Option<PageItem> {
    let (who, at) = (actor(&v["actor"]), text(v, "createdAt"));
    let name = || v["assignee"]["login"].as_str().map(str::to_owned);
    Some(match v["__typename"].as_str()? {
        "IssueComment" => PageItem::Comment { actor: actor(&v["author"]), at, association: text(v, "authorAssociation"), html: clean(&text(v, "bodyHTML")) },
        "LabeledEvent" => PageItem::Labels { actor: who, at, added: vec![label(&v["label"])], removed: Vec::new() },
        "UnlabeledEvent" => PageItem::Labels { actor: who, at, added: Vec::new(), removed: vec![label(&v["label"])] },
        "AssignedEvent" => PageItem::Assigned { actor: who, at, added: vec![name()?], removed: Vec::new() },
        "UnassignedEvent" => PageItem::Assigned { actor: who, at, added: Vec::new(), removed: vec![name()?] },
        "ClosedEvent" => PageItem::Closed { actor: who, at, reason: text(v, "stateReason") },
        "ReopenedEvent" => PageItem::Reopened { actor: who, at },
        "RenamedTitleEvent" => PageItem::Renamed { actor: who, at, from: text(v, "previousTitle"), to: text(v, "currentTitle") },
        // A commit in a repository this login cannot read comes back empty.
        "ReferencedEvent" if v["commit"].is_object() => {
            let c = &v["commit"];
            PageItem::Commits { actor: who, at, commits: vec![PageCommit { sha: text(c, "abbreviatedOid"), message: text(c, "messageHeadline"), url: text(c, "url") }] }
        }
        "CrossReferencedEvent" => PageItem::Mentioned { actor: who, at, source: reference(&v["source"], repo)? },
        _ => return None,
    })
}

/// Adds `next`, or folds it into the last item when that is the same kind by the same person.
fn fold(mut out: Vec<PageItem>, next: PageItem) -> Vec<PageItem> {
    match (out.last_mut(), next) {
        (Some(PageItem::Labels { actor, at, added, removed }), PageItem::Labels { actor: who, at: when, added: more, removed: less }) if *actor == who => {
            added.extend(more);
            removed.extend(less);
            *at = when;
        }
        (Some(PageItem::Assigned { actor, at, added, removed }), PageItem::Assigned { actor: who, at: when, added: more, removed: less }) if *actor == who => {
            added.extend(more);
            removed.extend(less);
            *at = when;
        }
        (Some(PageItem::Commits { actor, at, commits }), PageItem::Commits { actor: who, at: when, commits: more }) if *actor == who => {
            commits.extend(more);
            *at = when;
        }
        (_, next) => out.push(next),
    }
    out
}

fn page(repo: &str, answer: &Value) -> Option<IssuePage> {
    let v = &answer["data"]["repository"]["issue"];
    let line = &v["timelineItems"];
    let read = nodes(line);
    let refs = |list: &Value| nodes(list).iter().filter_map(|r| reference(r, repo)).collect::<Vec<_>>();
    Some(IssuePage {
        repo: repo.to_owned(),
        number: u32::try_from(v["number"].as_u64()?).ok()?,
        title: text(v, "title"),
        url: text(v, "url"),
        open: v["state"] == "OPEN",
        reason: if v["state"] == "OPEN" { String::new() } else { text(v, "stateReason") },
        author: actor(&v["author"]),
        at: text(v, "createdAt"),
        association: text(v, "authorAssociation"),
        html: clean(&text(v, "bodyHTML")),
        labels: nodes(&v["labels"]).iter().map(label).collect(),
        assignees: nodes(&v["assignees"]).iter().map(actor).collect(),
        participants: nodes(&v["participants"]).iter().map(actor).collect(),
        category: v["issueType"]["name"].as_str().map(str::to_owned),
        milestone: v["milestone"]["title"].as_str().map(str::to_owned),
        parent: reference(&v["parent"], repo),
        children: refs(&v["subIssues"]),
        pulls: refs(&v["closedByPullRequestsReferences"]),
        items: read.iter().filter_map(|n| item(n, repo)).fold(Vec::new(), fold),
        earlier: u32::try_from(line["totalCount"].as_u64().unwrap_or(0)).unwrap_or(0).saturating_sub(u32::try_from(read.len()).unwrap_or(0)),
    })
}

#[cfg(test)]
#[path = "page_test.rs"]
mod tests;
