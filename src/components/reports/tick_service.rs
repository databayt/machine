//! The service half of a tick: the reports the shared report service holds and nobody decided yet, highest priority first. A report
//! is judged only when its GitHub issue is open and carries no decided label (a person's yes on `accepted` is final), and only in a
//! repo the config lists under `service_repos`. The decision is recorded in the service BEFORE GitHub is touched.

use std::{collections::HashMap, path::Path};

use super::{
    act::Source,
    config::Config,
    github::{Info, gh, labels_args, parse_infos},
    log,
    parse::{Parsed, host_of, model_text},
    service::{Service, ServiceError},
    tick::{DECIDED, PER_TICK, apply, judge_text, new_line, record},
    types::{Facts, Line, Summary, Verdict},
    wire::{Decision, Remote, decision_body, sort_waiting},
};

/// Whether this waiting report is the judge's to look at, given what GitHub says of its issue. A lookup that failed, an issue that
/// is not there and one that is closed are all a no: the judge never decides on a guess.
#[must_use]
pub fn eligible(r: &Remote, info: Option<&Info>, log: &[Line], cfg: &Config) -> bool {
    let Some(number) = r.issue else { return false };
    let Some(info) = info.filter(|i| i.open) else { return false };
    if !cfg.has_service_repo(r.repo_name()) || !r.waiting() {
        return false;
    }
    // The service files a support case with its own `support` label: that says nothing about a verdict.
    let decided = DECIDED.iter().any(|d| info.labels.iter().any(|l| l == d) && !(*d == "support" && r.kind == "support"));
    !decided && !log::settled_for(log, r.repo_name(), number, Some(&r.ref_id), cfg)
}

/// What the models read: the words, the page's path and the role. Never an id, a name or the full URL.
#[must_use]
pub fn text_of(r: &Remote) -> String {
    model_text(&Parsed { description: r.description.clone(), page: r.page.clone(), role: r.role.clone(), ..Parsed::default() })
}

/// The facts the verdict rules need, from the service's own fields (it already knows who is team and what the words are).
#[must_use]
pub fn facts_of_remote(r: &Remote) -> Facts {
    Facts { team: r.team, anonymous: r.anonymous, role: r.role.as_ref().map(|x| x.to_uppercase()), host: r.page.as_deref().and_then(host_of), gibberish: r.gibberish }
}

/// The class the decision records: Haiku's, else the 2B's.
fn kind_of(line: &Line) -> Option<(String, u8)> {
    line.haiku.as_ref().or(line.two_b.as_ref()).map(|a| (a.class.clone(), a.confidence))
}

fn verdict_word(v: Verdict) -> &'static str {
    match v {
        Verdict::Take => "take",
        Verdict::Reject => "reject",
        Verdict::Support => "support",
        Verdict::Hold => "hold",
    }
}

/// The waiting reports, their GitHub issues looked up once per repo, each judged.
pub(super) async fn service_round(svc: &Service, cfg: &Config, log_path: &Path, sum: &mut Summary) {
    let mut waiting = match svc.queue_all(0, true).await {
        Ok(w) => w,
        Err(e) => {
            sum.errors.push(e.to_string());
            return;
        }
    };
    waiting.retain(|r| r.issue.is_some() && cfg.has_service_repo(r.repo_name()));
    sort_waiting(&mut waiting);
    sum.seen += waiting.len();
    let seen_log = log::read(log_path);
    let mut infos: HashMap<String, Result<HashMap<u32, Info>, String>> = HashMap::new();
    let mut judged = 0;
    for r in &waiting {
        if judged >= PER_TICK {
            break;
        }
        let repo = r.repo_name().to_owned();
        if !infos.contains_key(&repo) {
            let got = gh(&labels_args(&repo)).await.and_then(|j| parse_infos(&j));
            if let Err(e) = &got {
                sum.errors.push(format!("{repo}: {e}"));
            }
            infos.insert(repo.clone(), got);
        }
        let info = infos.get(&repo).and_then(|m| m.as_ref().ok()).and_then(|m| m.get(&r.issue.unwrap_or(0)));
        if !eligible(r, info, &seen_log, cfg) {
            continue;
        }
        if judge_one(svc, cfg, log_path, r, sum).await {
            judged += 1;
        }
    }
}

/// One report: judge, record in the service, change GitHub, log. `false` when it was left alone.
async fn judge_one(svc: &Service, cfg: &Config, log_path: &Path, r: &Remote, sum: &mut Summary) -> bool {
    let number = r.issue.unwrap_or(0);
    let result = if r.description.trim().is_empty() { None } else { judge_text(&text_of(r), &facts_of_remote(r), cfg).await };
    let Some((said, out)) = result else {
        sum.skipped += 1;
        return false;
    };
    // One take per tick; the rest wait for the next one.
    if out.verdict == Verdict::Take && sum.taken >= 1 && cfg.auto_take {
        return false;
    }
    let mut line = new_line(r.repo_name(), number, &said, &out, Some(r));
    if log::on(out.verdict, cfg) {
        let (en, ar) = said.reasons();
        let (kind, conf) = kind_of(&line).unzip();
        let d = Decision { verdict: verdict_word(out.verdict), by: "auto", kind: kind.as_deref(), confidence: conf, reason_en: &en, reason_ar: &ar };
        let sent = match decision_body(&d) {
            Ok(body) => svc.decide(&r.ref_id, &body).await,
            Err(e) => Err(ServiceError::Bad(e)),
        };
        match sent {
            Ok(()) => {}
            Err(ServiceError::Conflict) => {
                // A person decided first: leave it, and leave GitHub alone.
                sum.skipped += 1;
                return false;
            }
            Err(e) => {
                sum.errors.push(format!("{}#{number}: {e}", r.repo_name()));
                return false;
            }
        }
    }
    let src = Source { quiet: r.kind == "support", from_support: r.kind == "support" };
    apply(cfg, &mut line, &said, src, sum).await;
    record(log_path, &line, sum);
    sum.service += 1;
    true
}
