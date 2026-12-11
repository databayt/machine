//! One look at the open reports: judge the new ones, write the log, act when switched on, tell the person about new holds.

use std::{
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

use super::{
    act::{self, Said},
    classify::classify,
    config::Config,
    github::open_reports,
    judge::combine,
    log, notify,
    parse::{facts_of, model_text, parse},
    types::{Issue, Line, Summary, Verdict},
};

/// The most issues judged in one tick: a flood of reports spreads over the next ticks.
const PER_TICK: usize = 10;
/// Labels that say a report is already decided.
const DECIDED: [&str; 5] = ["accepted", "auto-rejected", "auto-taken", "support", "judged"];

static RUNNING: AtomicBool = AtomicBool::new(false);

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// The issues still to judge.
#[must_use]
pub fn fresh<'a>(issues: &'a [Issue], log: &[Line], cfg: &Config) -> Vec<&'a Issue> {
    issues.iter().filter(|i| !DECIDED.iter().any(|l| i.has(l)) && !log::settled(log, &i.repo, i.number, cfg)).collect()
}

/// One tick. Never panics and never overlaps itself.
pub async fn tick(cfg: &Config, log_path: &Path) -> Summary {
    if RUNNING.swap(true, Ordering::SeqCst) {
        return Summary { errors: vec!["a tick is already running".into()], ..Summary::default() };
    }
    let out = run(cfg, log_path).await;
    RUNNING.store(false, Ordering::SeqCst);
    out
}

async fn run(cfg: &Config, log_path: &Path) -> Summary {
    let mut sum = Summary::default();
    let (issues, errors) = open_reports(&cfg.repos).await;
    sum.errors = errors;
    sum.seen = issues.len();
    let seen_log = log::read(log_path);
    for issue in fresh(&issues, &seen_log, cfg).into_iter().take(PER_TICK) {
        let parsed = parse(&issue.body);
        let (two_b, haiku) = if parsed.description.is_empty() { (None, None) } else { classify(&model_text(&parsed)).await };
        let out = combine(two_b.as_ref().map(|l| &l.answer), haiku.as_ref().map(|l| &l.answer), &facts_of(&parsed), cfg);
        // One take per tick; the rest wait for the next one.
        if out.verdict == Verdict::Take && sum.taken >= 1 && cfg.auto_take {
            continue;
        }
        let said = Said { two_b, haiku };
        let (reason_en, reason_ar) = said.reasons();
        let mut line = Line {
            number: issue.number,
            repo: issue.repo.clone(),
            two_b: said.two_b.as_ref().map(|l| l.answer.clone()),
            haiku: said.haiku.as_ref().map(|l| l.answer.clone()),
            verdict: out.verdict,
            why: out.why.to_owned(),
            reason_en,
            reason_ar,
            acted: false,
            failed: false,
            at: now(),
        };
        if log::on(out.verdict, cfg) {
            act::ensure_labels(&issue.repo, &cfg.lead).await;
            match act::run(&act::plan(out.verdict, cfg, &issue.repo, issue.number, &said), cfg).await {
                Ok(()) => line.acted = true,
                Err(e) => {
                    line.failed = true;
                    sum.errors.push(format!("{}#{}: {e}", issue.repo, issue.number));
                }
            }
        }
        if let Err(e) = log::append(log_path, &line) {
            sum.errors.push(e);
        }
        sum.judged += 1;
        match out.verdict {
            Verdict::Hold => sum.held += 1,
            Verdict::Take => sum.taken += usize::from(line.acted),
            Verdict::Reject => sum.rejected += usize::from(line.acted),
            Verdict::Support => sum.supported += usize::from(line.acted),
        }
    }
    notify::held(sum.held).await;
    sum
}
