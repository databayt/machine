//! One look at the new reports, by every registered computer: the loop's state is read from the report service first (the config,
//! the pause), then the service's waiting reports, then GitHub's own search (at most every `tick_minutes`). Each report is CLAIMED
//! in the service before it is judged, so exactly one computer judges it; a computer that cannot read the service does nothing that
//! minute. A report opened before the config's `since` is never looked at. A lock file keeps the app's loop and
//! `Kun --reports-tick` from overlapping on one computer, and a pause (kept in the service) turns every switch off.

use std::{collections::HashSet, path::Path};

use super::{
    act::{Said, Source},
    config::{self, Config},
    fix::Fixer,
    github::Info,
    hooks::{Hooks, Real},
    live::{Live, Opened, open},
    lock, log, overturn,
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

/// The issues still to judge: undecided, not settled in the log, opened at or after `since`.
#[must_use]
pub fn fresh<'a>(issues: &'a [Issue], log: &[Line], cfg: &Config) -> Vec<&'a Issue> {
    let since = cfg.since_epoch();
    issues.iter().filter(|i| config::created_ok(since, &i.created_at) && !DECIDED.iter().any(|l| i.has(l)) && !log::settled(log, &i.repo, i.number, cfg)).collect()
}

/// Whether labels say the issue was decided (or it is closed): a report that may not be judged now.
#[must_use]
pub(super) fn decided(info: &Info) -> bool {
    !info.open || DECIDED.iter().any(|d| info.labels.iter().any(|l| l == d))
}

/// One tick of this computer. Never panics and never overlaps itself, in this process or another.
pub async fn tick() -> Summary {
    match open().await {
        Opened::On(live) => tick_live(&Real, &live).await,
        Opened::Off => Summary::default(),
        Opened::Down(why) => Summary { errors: vec![why], ..Summary::default() },
    }
}

/// The tick of a loop that was read. The pause and the cutoff are settled first; nothing runs without a cutoff.
pub async fn tick_live<H: Hooks>(hooks: &H, live: &Live) -> Summary {
    let (dir, log_path) = (live.dir(), live.log_path());
    let Some(_guard) = lock::acquire(&dir.join("tick.lock"), state::now()) else {
        return Summary { errors: vec!["a tick is already running".into()], ..Summary::default() };
    };
    let mut sum = Summary::default();
    if live.cfg.since_epoch().is_none() {
        sum.errors.push("the loop has no readable `since`: nothing is judged".into());
        return sum;
    }
    // A pause leaves the judging on and turns every switch off: the verdicts are logged as shadow and nothing acts.
    let paused = settle_pause(live, &log_path, &mut sum).await;
    let cfg = if paused { live.cfg.paused() } else { live.cfg.clone() };
    let fixer = hooks.fixer(&cfg, &live.login, live.svc.proxy_env());
    run(hooks, live, &cfg, &fixer, &dir, &mut sum).await;
    sum
}

/// Whether the loop is paused this tick. Two overturned decisions pause it, in the service; when that cannot be written the tick
/// counts as paused anyway and the next one tries again.
async fn settle_pause(live: &Live, log_path: &Path, sum: &mut Summary) -> bool {
    if live.paused.is_some() {
        // Paused already (by this computer, another, or a person): the overturns noted here are spent with it, so a Resume from any
        // computer starts clean and this one does not pause again at once.
        let now = state::now();
        if overturn::count(&log::read(log_path), now) >= overturn::LIMIT
            && let Err(e) = log::append(log_path, &overturn::pause_line(now))
        {
            sum.errors.push(e);
        }
        return true;
    }
    match overturn::enforce(log_path, &live.svc, false, state::now()).await {
        Ok(paused) => paused,
        Err(e) => {
            sum.errors.push(e);
            overturn::count(&log::read(log_path), state::now()) >= overturn::LIMIT
        }
    }
}

/// The model text and the facts of a report, judged: `None` when no model answered (the report is left for the next tick).
pub(super) async fn judge_text<H: Hooks>(hooks: &H, text: &str, facts: &Facts, cfg: &Config) -> Option<(Said, Outcome)> {
    hooks.judge(text, facts, cfg).await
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
pub(super) async fn apply<H: Hooks>(hooks: &H, cfg: &Config, fixer: &Fixer, line: &mut Line, said: &Said, src: Source, sum: &mut Summary) {
    if !log::on(line.verdict, cfg) {
        return;
    }
    match hooks.act(cfg, line, said, src, fixer).await {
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

/// Whether this computer now holds the claim. Another computer holding it is normal and silent; a claim that could not be asked for is
/// an error the tick reports, else a computer that cannot reach the service would look like a quiet day.
pub(super) async fn claimed(live: &Live, key: &str, sum: &mut Summary) -> bool {
    match live.svc.claim(key, &live.login).await {
        Ok(won) => won,
        Err(e) => {
            sum.errors.push(format!("{key}: {e}"));
            false
        }
    }
}

pub(super) fn record(log_path: &Path, line: &Line, sum: &mut Summary) {
    if let Err(e) = log::append(log_path, line) {
        sum.errors.push(e);
    }
    tally(sum, line);
}

async fn run<H: Hooks>(hooks: &H, live: &Live, cfg: &Config, fixer: &Fixer, dir: &Path, sum: &mut Summary) {
    let now = state::now();
    // What the service already holds, by repo and issue: the GitHub search leaves those alone.
    let mut known: HashSet<(String, u32)> = HashSet::new();
    let mut service_ok = cfg.service_repos.is_empty();
    if !cfg.service_repos.is_empty() {
        match live.svc.queue_all(now.saturating_sub(KNOWN_DAYS * 86_400), false).await {
            Ok(all) => {
                service_ok = true;
                known.extend(all.iter().filter_map(|r| Some((r.repo_name().to_owned(), r.issue?))));
                service_round(hooks, live, cfg, fixer, sum).await;
            }
            Err(e) => sum.errors.push(e.to_string()),
        }
    }
    // GitHub's own search, at most every `tick_minutes`. A repo the service owns is skipped when the service could not be read.
    if state::github_due(state::github_last(dir), now, cfg.every_minutes()) {
        let repos: Vec<String> = cfg.github_repos.iter().filter(|r| service_ok || !cfg.has_service_repo(r)).cloned().collect();
        if !repos.is_empty() {
            github_round(hooks, live, cfg, fixer, &repos, &known, sum).await;
        }
        state::github_stamp(dir, now);
    }
    hooks.notify(sum.held).await;
    keep_fixing(hooks, cfg, fixer, dir, sum.taken > 0);
}

/// A computer that can fix and has auto-take on starts the fix script after a take and at most every five minutes otherwise, so
/// the reports other computers took are fixed too. The script has its own lock.
fn keep_fixing<H: Hooks>(hooks: &H, cfg: &Config, fixer: &Fixer, dir: &Path, took: bool) {
    let now = state::now();
    if !fixer.able || !cfg.auto_take {
        return;
    }
    if took {
        state::fix_stamp(dir, now);
    } else if state::fix_due(state::fix_last(dir), now) {
        hooks.start_fix(fixer);
        state::fix_stamp(dir, now);
    }
}

async fn github_round<H: Hooks>(hooks: &H, live: &Live, cfg: &Config, fixer: &Fixer, repos: &[String], known: &HashSet<(String, u32)>, sum: &mut Summary) {
    let log_path = live.log_path();
    let (issues, errors) = hooks.search(repos).await;
    sum.errors.extend(errors);
    sum.seen += issues.len();
    let seen_log = log::read(&log_path);
    let mut judged = 0;
    for issue in fresh(&issues, &seen_log, cfg) {
        if judged >= PER_TICK {
            break;
        }
        if known.contains(&(issue.repo.clone(), issue.number)) {
            continue;
        }
        let key = format!("judge:{}#{}", issue.repo, issue.number);
        // Only the computer that holds the claim looks at this issue; a refusal or an error leaves it for the next tick.
        if !claimed(live, &key, sum).await {
            continue;
        }
        // The claim was won: someone may have decided it between the search and now.
        match hooks.info(&issue.repo, issue.number).await {
            Ok(Some(info)) if !decided(&info) => {}
            Ok(_) => continue,
            Err(e) => {
                sum.errors.push(format!("{}#{}: {e}", issue.repo, issue.number));
                let _ = live.svc.release(&key, &live.login).await;
                continue;
            }
        }
        let parsed = parse(&issue.body);
        let facts = facts_of(&parsed);
        let result = if parsed.description.is_empty() { None } else { judge_text(hooks, &model_text(&parsed), &facts, cfg).await };
        let Some((said, out)) = result else {
            // Empty words are a hold for a person; a model that did not answer is tried again next tick, by anyone.
            if parsed.description.is_empty() {
                let empty = Said::default();
                let out = Outcome { verdict: Verdict::Hold, why: "no_answer" };
                let mut entry = new_line(&issue.repo, issue.number, &empty, &out, None);
                apply(hooks, cfg, fixer, &mut entry, &empty, Source::default(), sum).await;
                record(&log_path, &entry, sum);
                judged += 1;
            } else {
                sum.skipped += 1;
                let _ = live.svc.release(&key, &live.login).await;
            }
            continue;
        };
        // One take per tick; the rest wait for the next one.
        if out.verdict == Verdict::Take && sum.taken >= 1 && cfg.auto_take {
            let _ = live.svc.release(&key, &live.login).await;
            continue;
        }
        let mut entry = new_line(&issue.repo, issue.number, &said, &out, None);
        apply(hooks, cfg, fixer, &mut entry, &said, Source::default(), sum).await;
        record(&log_path, &entry, sum);
        judged += 1;
    }
}
