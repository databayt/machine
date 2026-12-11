//! The org's issues that wait on this person, through the `gh` the person is signed in with.
//! Everything reaches `gh` as argv, never through a shell; a missing or signed-out `gh` is an empty
//! list with a reason.

use std::{process::Stdio, time::Duration};

use serde::Deserialize;
use tokio::process::Command;

use super::types::{Need, NeedsView};

const OWNER: &str = "databayt";
const TIMEOUT: Duration = Duration::from_secs(20);
const HUMAN: &str = "needs-human";
const REVIEW: &str = "status:review";

pub(crate) async fn gh(args: &[String]) -> Result<String, String> {
    let dirs = crate::driver::search_dirs();
    let bin = crate::driver::find_binary("gh", &dirs).ok_or_else(|| "gh is not installed".to_owned())?;
    let mut cmd = crate::quiet::hidden(Command::new(bin));
    cmd.env("PATH", crate::driver::run_path(&dirs))
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .env("NO_COLOR", "1")
        .kill_on_drop(true)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let out = tokio::time::timeout(TIMEOUT, cmd.output())
        .await
        .map_err(|_| "gh took too long".to_owned())?
        .map_err(|e| format!("gh could not start: {e}"))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        let err = String::from_utf8_lossy(&out.stderr);
        Err(err.lines().next().unwrap_or("gh failed").trim().to_owned())
    }
}

/// A GitHub login: letters, digits and hyphens.
pub(crate) fn valid_login(login: &str) -> bool {
    !login.is_empty() && login.len() <= 39 && !login.starts_with('-') && login.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn search_args(label: &str, who: &Who) -> Vec<String> {
    let mut a: Vec<String> = ["search", "issues", "--owner", OWNER, "--state", "open", "--label", label].map(str::to_owned).to_vec();
    match who {
        Who::Assigned => a.extend(["--assignee".to_owned(), "@me".to_owned()]),
        Who::For(login) => a.extend(["--label".to_owned(), format!("for:{login}")]),
    }
    a.extend(["--limit", "50", "--json", "number,title,url,repository,labels,updatedAt"].map(str::to_owned));
    a
}

enum Who {
    Assigned,
    For(String),
}

#[derive(Deserialize)]
struct Raw {
    number: u32,
    title: String,
    url: String,
    repository: RawRepo,
    #[serde(default)]
    labels: Vec<RawLabel>,
    #[serde(rename = "updatedAt", default)]
    updated_at: String,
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

/// `YYYY-MM-DDTHH:MM:SSZ` in seconds since the epoch; 0 when it is not that.
#[allow(clippy::many_single_char_names)] // y m d h mi s: the civil-date formula reads best in its own letters
pub(crate) fn epoch_of(iso: &str) -> u64 {
    let n = |r: std::ops::Range<usize>| iso.get(r).and_then(|s| s.parse::<i64>().ok());
    let (Some(y), Some(m), Some(d), Some(h), Some(mi), Some(s)) = (n(0..4), n(5..7), n(8..10), n(11..13), n(14..16), n(17..19)) else {
        return 0;
    };
    // Days from civil (Howard Hinnant).
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    u64::try_from(days * 86_400 + h * 3600 + mi * 60 + s).unwrap_or(0)
}

/// The needs in one `gh search issues` answer.
pub(super) fn parse(json: &str) -> Result<Vec<Need>, String> {
    let rows: Vec<Raw> = serde_json::from_str(json).map_err(|e| format!("gh answered something unexpected: {e}"))?;
    Ok(rows
        .into_iter()
        .map(|r| {
            let repo = r.repository.name.or_else(|| r.repository.name_with_owner.map(|n| n.rsplit('/').next().unwrap_or_default().to_owned())).unwrap_or_default();
            let human = r.labels.iter().any(|l| l.name == HUMAN);
            Need {
                id: format!("issue:{repo}#{}", r.number),
                kind: if human { "issue-human" } else { "issue-review" }.into(),
                title: r.title,
                source: format!("{repo}#{}", r.number),
                at: epoch_of(&r.updated_at),
                session: None,
                url: Some(r.url).filter(|u| u.starts_with("https://github.com/")),
                ..Need::default()
            }
        })
        .collect())
}

/// Merges the answers: one row per issue, a `needs-human` one winning over a `status:review` one.
pub(super) fn merge(lists: Vec<Vec<Need>>) -> Vec<Need> {
    let mut out: Vec<Need> = Vec::new();
    for n in lists.into_iter().flatten() {
        match out.iter_mut().find(|o| o.id == n.id) {
            Some(o) if n.kind == "issue-human" => *o = n,
            Some(_) => {}
            None => out.push(n),
        }
    }
    out
}

pub(super) async fn waiting() -> NeedsView {
    let login = match gh(&["api".into(), "user".into(), "--jq".into(), ".login".into()]).await {
        Ok(l) => l.trim().to_owned(),
        Err(reason) => return NeedsView { items: Vec::new(), reason: Some(reason) },
    };
    if !valid_login(&login) {
        return NeedsView { items: Vec::new(), reason: Some("gh answered no login".into()) };
    }
    let queries = [
        search_args(HUMAN, &Who::Assigned),
        search_args(REVIEW, &Who::Assigned),
        search_args(HUMAN, &Who::For(login.clone())),
        search_args(REVIEW, &Who::For(login)),
    ];
    let answers = futures_join(&queries).await;
    let mut lists = Vec::new();
    let mut reason = None;
    for a in answers {
        match a.and_then(|j| parse(&j)) {
            Ok(l) => lists.push(l),
            Err(e) => reason = Some(e),
        }
    }
    NeedsView { items: merge(lists), reason }
}

async fn futures_join(queries: &[Vec<String>; 4]) -> Vec<Result<String, String>> {
    let (a, b, c, d) = tokio::join!(gh(&queries[0]), gh(&queries[1]), gh(&queries[2]), gh(&queries[3]));
    vec![a, b, c, d]
}
