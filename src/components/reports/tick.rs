//! One look at the new reports: the report service's waiting queue first, then GitHub's own search (at most every `tick_minutes`).
//! Each one is judged, the log written, GitHub acted on when switched on, and the person told about new holds. A lock file keeps
//! the app's loop and `Kun --reports-tick` from judging the same report twice, and a pause turns every switch off.

use std::{collections::HashSet, path::Path};

use super::{
    act::{self, Said, Source},
    classify::classify,
    config::Config,
    github::open_reports,
    judge::combine,
    lock, log, notify,
    parse::{facts_of, model_text, parse},
    state,
    tick_service::service_round,
    types::{Facts, Issue, Line, Outcome, Summary, Verdict},
    wire::Remote,
};

/// The most reports judged in one round: a flood spreads over the next ticks.
pub(super) const PER_TICK: usize = 10;
/// Labels that say a report is already decided.
pub(super) const DECIDED: [&str; 5] = ["accepted", "auto-rejected", "auto-taken", "support", "judged"];
/// How far back the service's queue is read to know which reports it already holds.
const KNOWN_DAYS: u64 = 30;

/// The issues still to judge.
#[must_use]
pub fn fresh<'a>(issues: &'a [Issue], log: &[Line], cfg: &Config) -> Vec<&'a Issue> {
    issues.iter().filter(|i| !DECIDED.iter().any(|l| i.has(l)) && !log::settled(log, &i.repo, i.number, cfg)).collect()
}

/// One tick. Never panics and never overlaps itself, in this process or another.
pub async fn tick(cfg: &Config, log_path: &Path) -> Summary {
    let dir = log_path.parent().map(Path::to_path_buf).unwrap_or_default();
    let Some(_guard) = lock::acquire(&dir.join("tick.lock"), state::now()) else {
        return Summary { errors: vec!["a tick is already running".into()], ..Summary::default() };
    };
    // A pause leaves the judging on and turns every switch off: the verdicts are logged as shadow and nothing acts.
    let effective = if state::pause_read(&dir).is_some() { cfg.paused() } else { cfg.clone() };
    run(&effective, &dir, log_path).await
}

/// The model text and the facts of a report, judged: `None` when no model answered (the report is left for the next tick).
pub(super) async fn judge_text(text: &str, facts: &Facts, cfg: &Config) -> Option<(Said, Outcome)> {
    let (two_b, haiku) = classify(text).await;
    if two_b.is_none() && haiku.is_none() {
        return None;
    }
    let out = combine(two_b.as_ref().map(|l| &l.answer), haiku.as_ref().map(|l| &l.answer), facts, cfg);
    Some((Said { two_b, haiku }, out))
}

pub(super) fn new_line(repo: &str, number: u32, said: &Said, out: &Outcome, report: Option<&Remote>) -> Line {
    let (reason_en, reason_ar) = said.reasons();
    Line {
        number,
        repo: repo.to_owned(),
        two_b: said.two_b.as_ref().map(|l| l.answer.clone()),
        haiku: said.haiku.as_ref().map(|l| l.answer.clone()),
        verdict: out.verdict,
        why: out.why.to_owned(),
        reason_en,
        reason_ar,
        acted: false,
        failed: false,
        at: state::now(),
        report_ref: report.map(|r| r.ref_id.clone()),
        priority: report.map(|r| r.priority.clone()).filter(|p| !p.is_empty()),
    }
}

/// Changes GitHub for the verdict when its switch is on; marks the line.
pub(super) async fn apply(cfg: &Config, line: &mut Line, said: &Said, src: Source, sum: &mut Summary) {
    if !log::on(line.verdict, cfg) {
        return;
    }
    act::ensure_labels(&line.repo, &cfg.lead).await;
    match act::run(&act::plan_with(line.verdict, cfg, &line.repo, line.number, said, src)).await {
        Ok(()) => line.acted = true,
        Err(e) => {
            line.failed = true;
            sum.errors.push(format!("{}#{}: {e}", line.repo, line.number));
        }
    }
}

pub(super) fn tally(sum: &mut Summary, line: &Line) {
    sum.judged += 1;
    match line.verdict {
        Verdict::Hold => sum.held += 1,
        Verdict::Take => sum.taken += usize::from(line.acted),
        Verdict::Reject => sum.rejected += usize::from(line.acted),
        Verdict::Support => sum.supported += usize::from(line.acted),
    }
}

async fn run(cfg: &Config, dir: &Path, log_path: &Path) -> Summary {
    let mut sum = Summary::default();
    let now = state::now();
    // What the service already holds, by repo and issue: the GitHub search leaves those alone.
    let mut known: HashSet<(String, u32)> = HashSet::new();
    let mut service_ok = false;
    if !cfg.service_repos.is_empty()
        && let Some(svc) = super::service::Service::connect().await
    {
        match svc.queue_all(now.saturating_sub(KNOWN_DAYS * 86_400), false).await {
            Ok(all) => {
                service_ok = true;
                known.extend(all.iter().filter_map(|r| Some((r.repo_name().to_owned(), r.issue?))));
                service_round(&svc, cfg, log_path, &mut sum).await;
            }
            Err(e) => sum.errors.push(e.to_string()),
        }
    }
    // GitHub's own search, at most every `tick_minutes`. A repo the service owns is skipped when the service could not be read.
    if state::github_due(state::github_last(dir), now, cfg.every_minutes()) {
        let repos: Vec<String> = cfg.repos.iter().filter(|r| service_ok || !cfg.has_service_repo(r)).cloned().collect();
        if !repos.is_empty() {
            github_round(cfg, log_path, &repos, &known, &mut sum).await;
        }
        state::github_stamp(dir, now);
    }
    notify::held(sum.held).await;
    sum
}

async fn github_round(cfg: &Config, log_path: &Path, repos: &[String], known: &HashSet<(String, u32)>, sum: &mut Summary) {
    let (issues, errors) = open_reports(repos).await;
    sum.errors.extend(errors);
    sum.seen += issues.len();
    let seen_log = log::read(log_path);
    let mut judged = 0;
    for issue in fresh(&issues, &seen_log, cfg) {
        if judged >= PER_TICK {
            break;
        }
        if known.contains(&(issue.repo.clone(), issue.number)) {
            continue;
        }
        let parsed = parse(&issue.body);
        let facts = facts_of(&parsed);
        let result = if parsed.description.is_empty() { None } else { judge_text(&model_text(&parsed), &facts, cfg).await };
        let Some((said, out)) = result else {
            // Empty words are a hold for a person; a model that did not answer is tried again next tick.
            if parsed.description.is_empty() {
                let none = Said::default();
                let out = Outcome { verdict: Verdict::Hold, why: "no_answer" };
                let mut line = new_line(&issue.repo, issue.number, &none, &out, None);
                apply(cfg, &mut line, &none, Source::default(), sum).await;
                record(log_path, &line, sum);
                judged += 1;
            } else {
                sum.skipped += 1;
            }
            continue;
        };
        // One take per tick; the rest wait for the next one.
        if out.verdict == Verdict::Take && sum.taken >= 1 && cfg.auto_take {
            continue;
        }
        let mut line = new_line(&issue.repo, issue.number, &said, &out, None);
        apply(cfg, &mut line, &said, Source::default(), sum).await;
        record(log_path, &line, sum);
        judged += 1;
    }
}

pub(super) fn record(log_path: &Path, line: &Line, sum: &mut Summary) {
    if let Err(e) = log::append(log_path, line) {
        sum.errors.push(e);
    }
    tally(sum, line);
}
