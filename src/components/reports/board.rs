//! The board: every report as one row with the stage it is in. Pure: the service queue, the open GitHub reports the service does
//! not know, the judge log and the work files (this computer's and the service's) go in, minus the reports opened before `since`; rows ready to draw come out.
//!
//! A row's stage, first match wins: the work file's (a failed fix shows as held) > a reject > support > a hold > a take, or the
//! label `accepted` with no work file (investigating) > new. A verdict the judge only logged while its switch is off (shadow) is
//! a suggestion: the row stays in New and carries it, because nothing was done.

use super::{
    board_types::BoardRow,
    config,
    log::current,
    parse::{parse, path_of},
    types::{Issue, Line, Verdict},
    wire::{Remote, priority_rank},
    work::{Work, find},
};

/// The stages in the order the board lists them.
pub const STAGES: [&str; 8] = ["new", "investigating", "fixing", "tonight", "shipped", "held", "rejected", "support"];

pub struct Inputs<'a> {
    pub remote: &'a [Remote],
    pub issues: &'a [Issue],
    pub log: &'a [Line],
    pub work: &'a [Work],
    /// The loop's cutoff (unix seconds): a report created before it is not shown. No cutoff, no rows.
    pub since: Option<u64>,
}

/// A row, and what the Needs screen also shows of a held one.
pub struct Built {
    pub row: BoardRow,
    pub words: String,
    pub score: Option<u32>,
    /// When it last changed, unix seconds.
    pub at: u64,
}

fn has(labels: &[String], l: &str) -> bool {
    labels.iter().any(|x| x == l)
}

fn verdict_name(v: Verdict) -> &'static str {
    match v {
        Verdict::Take => "take",
        Verdict::Reject => "reject",
        Verdict::Support => "support",
        Verdict::Hold => "hold",
    }
}

/// The stage of a decided report; `decided` is `take`, `reject`, `support` or `hold`.
#[must_use]
pub fn stage_of(work: Option<&Work>, decided: Option<&str>, accepted: bool, status: &str) -> &'static str {
    let named = |s: &str| STAGES.iter().find(|x| **x == s).copied();
    if let Some(s) = work.and_then(|w| named(w.row_stage())) {
        return s;
    }
    match decided {
        Some("reject") => return "rejected",
        Some("support") => return "support",
        Some("hold") => return "held",
        Some("take") => return "investigating",
        _ => {}
    }
    if accepted {
        return "investigating";
    }
    match status {
        "resolved" => "shipped",
        "closed-not-planned" => "rejected",
        _ => "new",
    }
}

/// Who decided, from a log line the judge or a person wrote. A person's line says `Decided by <login>.`
fn who_of(line: &Line) -> String {
    if line.why == "human" {
        line.reason_en.strip_prefix("Decided by ").map(|r| r.trim_end_matches('.').to_owned()).filter(|r| !r.is_empty()).unwrap_or_else(|| "person".into())
    } else {
        "auto".into()
    }
}

fn label_priority(labels: &[String]) -> String {
    ["P0", "P1", "P2", "P3"].into_iter().find(|p| has(labels, p)).unwrap_or("P2").to_owned()
}

struct Facts<'a> {
    decided: Option<String>,
    by: Option<String>,
    suggestion: Option<String>,
    line: Option<&'a Line>,
}

/// What is decided about a report: the service's word, else what GitHub's labels and the log say.
fn facts<'a>(remote: Option<&Remote>, labels: &[String], line: Option<&'a Line>) -> Facts<'a> {
    let mut f = Facts { decided: None, by: None, suggestion: None, line };
    if let Some(v) = remote.and_then(|r| r.verdict.clone()) {
        f.by = remote.and_then(|r| r.decided_by.clone());
        f.decided = Some(v);
        return f;
    }
    if let Some(l) = line {
        if l.acted {
            f.decided = Some(verdict_name(l.verdict).to_owned());
            f.by = Some(who_of(l));
        } else if l.verdict == Verdict::Hold {
            f.decided = Some("hold".into());
        } else {
            f.suggestion = Some(verdict_name(l.verdict).to_owned());
        }
    }
    // GitHub's own labels: the service's support label means a desk case, not a verdict, so only a GitHub-only report reads it.
    if f.decided.is_none() && remote.is_none() {
        let accepted = has(labels, "accepted") || has(labels, "auto-taken");
        if has(labels, "needs-human") && has(labels, "judged") && !accepted {
            f.decided = Some("hold".into());
        } else if has(labels, "support") {
            f.decided = Some("support".into());
        }
    }
    f
}

/// The title without the intake's `[bug/other]` in front: the board shows the kind its own way.
fn bare_title(title: &str) -> &str {
    title.strip_prefix('[').and_then(|t| t.split_once("] ")).filter(|(tag, _)| tag.contains('/') && !tag.contains(' ')).map_or(title, |(_, rest)| rest)
}

/// Whether a school's name is only its database id, which says nothing to a reader.
fn is_id(s: &str) -> bool {
    s.len() >= 20 && s.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
}

fn row(remote: Option<&Remote>, issue: Option<&Issue>, log: &[Line], work: &[Work]) -> Built {
    let repo = remote.map(|r| r.repo_name().to_owned()).or_else(|| issue.map(|i| i.repo.clone())).unwrap_or_default();
    let number = remote.and_then(|r| r.issue).or_else(|| issue.map(|i| i.number));
    let ref_id = remote.map(|r| r.ref_id.clone());
    let labels: &[String] = issue.map_or(&[], |i| &i.labels);
    let w = number.and_then(|n| find(work, &repo, n));
    let line = current(log, &repo, number.unwrap_or(0), ref_id.as_deref());
    let f = facts(remote, labels, line);
    let accepted = has(labels, "accepted") || has(labels, "auto-taken");
    let status = remote.map_or("open", |r| r.status.as_str());
    // Someone fixed it outside the loop and it waits for acceptance: not held, whatever the judge said of it before.
    let stage = if w.is_none() && has(labels, "status:review") { "shipped" } else { stage_of(w, f.decided.as_deref(), accepted, status) };
    let parsed = issue.map(|i| parse(&i.body));

    let (judge_en, judge_ar) = match (remote.map(Remote::reasons), line) {
        (Some((en, ar)), _) if !en.is_empty() || !ar.is_empty() => (en, ar),
        (_, Some(l)) => (l.reason_en.clone(), l.reason_ar.clone()),
        _ => (String::new(), String::new()),
    };
    let (why_en, why_ar) = match w.map(|w| w.why.trim()).filter(|s| !s.is_empty()) {
        Some(s) => (s.to_owned(), s.to_owned()),
        None => (judge_en, judge_ar),
    };
    let page = remote.and_then(|r| r.page.as_deref()).or_else(|| parsed.as_ref().and_then(|p| p.page.as_deref())).and_then(path_of);
    let created = remote.and_then(|r| r.created_at.clone()).or_else(|| issue.map(|i| i.created_at.clone()).filter(|c| !c.is_empty()));
    let key = ref_id.clone().unwrap_or_else(|| format!("{repo}#{}", number.unwrap_or(0)));
    let decided = f.decided.is_some() || accepted;
    let built = BoardRow {
        key,
        repo,
        number,
        ref_id,
        title: bare_title(&remote.map(|r| r.title.clone()).or_else(|| issue.map(|i| i.title.clone())).unwrap_or_default()).to_owned(),
        url: remote.and_then(|r| r.url.clone()).filter(|u| u.starts_with("https://github.com/")).or_else(|| issue.map(|i| i.url.clone()).filter(|u| u.starts_with("https://github.com/"))),
        stage: stage.to_owned(),
        priority: remote.map(|r| r.priority.clone()).filter(|p| !p.is_empty()).unwrap_or_else(|| label_priority(labels)),
        reporters: remote.map_or(1, |r| r.reporters.max(1)),
        kind: remote.map_or_else(|| if has(labels, "type:bug") { "bug".into() } else { String::new() }, |r| r.kind.clone()),
        proof: remote.map(|r| r.proof.clone()).filter(|p| !p.is_empty()).unwrap_or_else(|| "none".into()),
        role: remote.and_then(|r| r.role.clone()).or_else(|| parsed.as_ref().and_then(|p| p.role.clone())),
        school: remote.and_then(|r| r.tenant.clone()).filter(|t| !is_id(t)),
        page,
        created_at: created,
        why_en,
        why_ar,
        decided_by: f.by,
        evidence: remote.map_or(0, |r| r.evidence),
        commit: w.and_then(|w| w.commit.clone()),
        suggestion: f.suggestion.filter(|_| stage == "new"),
        decided,
        locked: w.is_some_and(Work::locked),
        worker: w.filter(|w| matches!(w.row_stage(), "investigating" | "fixing")).and_then(|w| w.by.clone()),
    };
    let words = remote.map(|r| r.description.clone()).or_else(|| parsed.map(|p| p.description)).unwrap_or_default();
    let score = f.line.and_then(|l| l.haiku.as_ref().or(l.two_b.as_ref())).map(|a| u32::from(a.confidence)).or_else(|| remote.and_then(Remote::confidence).map(u32::from));
    let at = remote.map_or_else(|| issue.map_or(0, |i| crate::needs::epoch_of(&i.updated_at)), Remote::updated);
    Built { row: built, words, score, at }
}

fn order(b: &BoardRow) -> usize {
    STAGES.iter().position(|s| *s == b.stage).unwrap_or(STAGES.len())
}

/// Every report as a row, grouped by stage, then by priority, then the oldest first.
#[must_use]
pub fn build(i: &Inputs) -> Vec<Built> {
    let known = |repo: &str, n: u32| i.remote.iter().any(|r| r.repo_name() == repo && r.issue == Some(n));
    let in_time = |created: &str| config::created_ok(i.since, created);
    let mut out: Vec<Built> = i
        .remote
        .iter()
        .filter(|r| in_time(r.created_at.as_deref().unwrap_or_default()))
        .map(|r| row(Some(r), r.issue.and_then(|n| i.issues.iter().find(|x| x.repo == r.repo_name() && x.number == n)), i.log, i.work))
        .collect();
    out.extend(i.issues.iter().filter(|x| !known(&x.repo, x.number) && in_time(&x.created_at)).map(|x| row(None, Some(x), i.log, i.work)));
    out.sort_by(|a, b| {
        order(&a.row).cmp(&order(&b.row)).then_with(|| priority_rank(&a.row.priority).cmp(&priority_rank(&b.row.priority))).then_with(|| {
            // an unknown age goes last
            let age = |r: &BoardRow| r.created_at.clone().unwrap_or_else(|| "9".into());
            age(&a.row).cmp(&age(&b.row))
        }).then_with(|| a.row.key.cmp(&b.row.key))
    });
    out
}
