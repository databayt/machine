//! The commands of the `reports` plugin: the human's `take` and `reject` (they act on GitHub whatever the auto switches say, because
//! a person decided; a report the service holds is recorded there first) and `judge_now`, one tick on demand. The board's own
//! commands are in `board_cmd`.

use tauri::{Runtime, ipc::Invoke};

use super::{
    act::{self, plan_reject, plan_take},
    board_cmd,
    config::{self, Config},
    fix::Fixer,
    github::login,
    hooks::Real,
    live::{Live, Opened, open},
    log, overturn,
    tick::tick_live,
    types::{Line, Summary, Verdict},
    wire::{Decision, decision_body},
};

const REASON_MAX: usize = 500;

/// The loop as the service holds it, for a command that needs it: refused when the loop is off here or the service cannot be read.
pub(super) async fn live() -> Result<Live, String> {
    match open().await {
        Opened::On(l) => Ok(*l),
        Opened::Off => Err("the report judge is off on this computer".to_owned()),
        Opened::Down(why) => Err(format!("the report service could not be read: {why}")),
    }
}

pub(super) fn fixer_of(l: &Live) -> Fixer {
    Fixer::here(&l.cfg, &l.login, l.svc.proxy_env())
}

/// A repo of the judge's lists and an issue number, or why not.
pub(super) fn check(cfg: &Config, repo: &str, number: u32) -> Result<(), String> {
    if number == 0 {
        return Err("bad issue number".into());
    }
    if !config::valid_name(repo) || !cfg.has_repo(repo) {
        return Err("that repo is not one the judge watches".into());
    }
    Ok(())
}

/// The reason with control characters gone, or why it cannot be used.
pub(super) fn clean_reason(reason: &str) -> Result<String, String> {
    let r: String = reason.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let r = r.split_whitespace().collect::<Vec<_>>().join(" ");
    if r.is_empty() {
        return Err("a reason is required".into());
    }
    Ok(r.chars().take(REASON_MAX).collect())
}

/// The service's ref and kind of the report that is this issue, when the service holds one. A service that cannot be asked is an
/// error: a person's decision is never half recorded.
async fn ref_of(l: &Live, repo: &str, number: u32) -> Result<Option<(String, String)>, String> {
    if !l.cfg.has_service_repo(repo) {
        return Ok(None);
    }
    let all = l.svc.queue_all(0, false).await.map_err(|e| e.to_string())?;
    Ok(all.iter().find(|r| r.repo_name() == repo && r.issue == Some(number)).map(|r| (r.ref_id.clone(), r.kind.clone())))
}

/// Records a person's decision in the service when it holds the report; returns the report's kind.
async fn record(l: &Live, repo: &str, number: u32, verdict: &str, who: &str, reason: &str) -> Result<Option<String>, String> {
    let Some((id, kind)) = ref_of(l, repo, number).await? else { return Ok(None) };
    let body = decision_body(&Decision { verdict, by: who, kind: None, confidence: None, reason_en: reason, reason_ar: "" })?;
    l.svc.decide(&id, &body).await.map_err(|e| e.to_string())?;
    Ok(Some(kind))
}

/// `take` — accept a report: labels, the comment, and the fix run.
#[tauri::command]
async fn take(repo: String, number: u32) -> Result<(), String> {
    let l = live().await?;
    check(&l.cfg, &repo, number)?;
    let who = login().await?;
    let log_path = l.log_path();
    let overturns = overturn::is_overturn(log::current(&log::read(&log_path), &repo, number, None), Verdict::Take);
    let kind = record(&l, &repo, number, "take", &who, "").await?;
    act::ensure_labels(&repo, &l.cfg.lead).await;
    act::run(&plan_take(&l.cfg, &repo, number, &who, kind.as_deref() == Some("support")), &fixer_of(&l)).await?;
    decided(&l, &repo, number, Verdict::Take, &who, overturns).await;
    Ok(())
}

pub(super) fn human_line(repo: &str, number: u32, verdict: Verdict, who: &str) -> Line {
    Line {
        number,
        repo: repo.to_owned(),
        two_b: None,
        haiku: None,
        verdict,
        why: "human".into(),
        reason_en: format!("Decided by {who}."),
        reason_ar: String::new(),
        acted: true,
        failed: false,
        at: super::state::now(),
        report_ref: None,
        priority: None,
    }
}

/// The person's decision goes in the log, so a search that has not caught up cannot show the report again.
/// A person who overturned what the judge had done is noted too; the second one in seven days pauses the judge for every computer.
pub(super) async fn decided(l: &Live, repo: &str, number: u32, verdict: Verdict, who: &str, overturns: bool) {
    let log_path = l.log_path();
    let _ = log::append(&log_path, &human_line(repo, number, verdict, who));
    if overturns {
        let _ = overturn::record(&log_path, &l.svc, l.paused.is_some(), &overturn::overturn_line(repo, number, None, super::state::now())).await;
    }
}

/// `reject` — close a report as not planned, with the person's reason.
#[tauri::command]
async fn reject(repo: String, number: u32, reason: String) -> Result<(), String> {
    let l = live().await?;
    check(&l.cfg, &repo, number)?;
    let reason = clean_reason(&reason)?;
    let who = login().await?;
    let overturns = overturn::is_overturn(log::current(&log::read(&l.log_path()), &repo, number, None), Verdict::Reject);
    record(&l, &repo, number, "reject", &who, &reason).await?;
    act::run(&plan_reject(&repo, number, &who, &reason), &Fixer::none()).await?;
    decided(&l, &repo, number, Verdict::Reject, &who, overturns).await;
    Ok(())
}

/// `judge_now` — one tick on demand; what it did.
#[tauri::command]
async fn judge_now() -> Result<Summary, String> {
    let l = live().await?;
    Ok(tick_live(&Real, &l).await)
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![take, reject, judge_now, board_cmd::reports_board, board_cmd::report_detail, board_cmd::report_evidence, board_cmd::undo_report, board_cmd::pause_reports, super::waiting::waiting_issues]
}
