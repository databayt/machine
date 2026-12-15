//! The board's commands: the whole board, one report's detail, a piece of evidence, undo and pause.

use super::{
    act::{self, plan_undo},
    actions::{check, fixer_of, live},
    fix::{can_fix, facts_here},
    board::{Inputs, build},
    board_data::load,
    board_types::{Board, Detail},
    detail::detail_of,
    github::{gh, login, parse_infos, view_args},
    log, open, overturn,
    service::Service,
    state,
    types::Line,
    wire::{Decision, decision_body, valid_ref},
    work::{self, diff_of, find},
};

async fn service() -> Result<Service, String> {
    Service::connect().await.ok_or_else(|| "this computer has no way to reach the report service".to_owned())
}

fn state_dir() -> Result<std::path::PathBuf, String> {
    super::config::home().map(|h| state::dir_in(&h)).ok_or_else(|| "no home folder".to_owned())
}

/// `reports_board` — every report with its stage, the pause, and the sources that could not be read.
#[tauri::command]
pub(super) async fn reports_board() -> Board {
    let l = load().await;
    let since = l.cfg.as_ref().and_then(super::config::Config::since_epoch);
    let rows = build(&Inputs { remote: &l.remote, issues: &l.issues, log: &l.log, work: &l.work, since }).into_iter().map(|b| b.row).collect();
    // A computer that judges but cannot fix says what it lacks; one that can says nothing.
    let fix = l.cfg.as_ref().and_then(|c| can_fix(&facts_here(c)).err()).map(|m| m.code().to_owned());
    Board { paused: l.paused, rows, off: l.cfg.is_none(), errors: l.errors, fix }
}

/// `report_detail` — the words, the metadata, the decision, the evidence list and the fix's diff of one report.
#[tauri::command]
pub(super) async fn report_detail(report_ref: String) -> Result<Detail, String> {
    let svc = service().await?;
    let record = svc.report(&report_ref).await.map_err(|e| e.to_string())?;
    let dir = state_dir()?;
    let repo = record["repo"].as_str().unwrap_or_default().rsplit('/').next().unwrap_or_default().to_owned();
    let number = record["issue"].as_u64().and_then(|n| u32::try_from(n).ok()).unwrap_or(0);
    // This computer's work files and, when the service answers, every computer's work: the newest wins.
    let remote = svc.loop_state().await.map(|raw| work::from_service(&raw.work)).unwrap_or_default();
    let all = work::merge(work::read_all(&dir), remote);
    let w = find(&all, &repo, number);
    let diff = w.and_then(|w| diff_of(&dir, w));
    Ok(detail_of(&record, w, diff))
}

/// `report_evidence` — saves the n-th file to a temporary file and opens it with the default app (images, audio, video only).
#[tauri::command]
pub(super) async fn report_evidence(report_ref: String, n: u8) -> Result<(), String> {
    let svc = service().await?;
    let (path, _) = svc.evidence(&report_ref, n).await.map_err(|e| e.to_string())?;
    open::open_file(&path)
}

/// `undo_report` — clears the decision in the service, takes the judge's labels off the issue and reopens it when it was closed.
/// Refused once the night's batch has the fix or it shipped.
#[tauri::command]
pub(super) async fn undo_report(repo: String, number: u32, report_ref: String) -> Result<(), String> {
    let l = live().await?;
    check(&l.cfg, &repo, number)?;
    if !valid_ref(&report_ref) {
        return Err("that is not a report".into());
    }
    let svc = &l.svc;
    let record = svc.report(&report_ref).await.map_err(|e| e.to_string())?;
    let same = record["repo"].as_str().is_some_and(|r| r.rsplit('/').next() == Some(repo.as_str())) && record["issue"].as_u64() == Some(u64::from(number));
    if !same {
        return Err("that report is not that issue".into());
    }
    let dir = state_dir()?;
    if find(&work::merge(work::read_all(&dir), l.work.clone()), &repo, number).is_some_and(work::Work::locked) {
        return Err("the fix is in tonight's batch or shipped: it cannot be undone from here".into());
    }
    let who = login().await?;
    let body = decision_body(&Decision { verdict: "undo", by: &who, kind: None, confidence: None, reason_en: "", reason_ar: "" })?;
    svc.decide(&report_ref, &body).await.map_err(|e| e.to_string())?;
    let closed = gh(&view_args(&repo, number)).await.ok().and_then(|j| parse_infos(&j).ok()).and_then(|m| m.get(&number).map(|i| !i.open)).unwrap_or(false);
    let overturns = record["verdict"].is_string() && record["decidedBy"].as_str() == Some("auto");
    let desk = record["kind"].as_str() == Some("support");
    let ran = act::run(&plan_undo(&repo, number, closed, desk), &fixer_of(&l)).await;
    // The judge looks at it again whatever happened on GitHub: the service has already cleared it.
    let log_path = l.log_path();
    let _ = log::append(&log_path, &undo_line(&repo, number, &report_ref));
    if overturns {
        let _ = overturn::record(&log_path, svc, l.paused.is_some(), &overturn::overturn_line(&repo, number, Some(&report_ref), state::now())).await;
    }
    ran
}

fn undo_line(repo: &str, number: u32, report_ref: &str) -> Line {
    let mut line = super::actions::human_line(repo, number, super::types::Verdict::Hold, "");
    line.why = Line::UNDO.into();
    line.acted = false;
    line.reason_en = String::new();
    line.report_ref = Some(report_ref.to_owned());
    line
}

/// `pause_reports` — while paused no automatic verdict acts on any computer (judging goes on, logged as shadow). Both ways name the
/// person; the pause is kept in the report service.
#[tauri::command]
pub(super) async fn pause_reports(on: bool, why: String) -> Result<(), String> {
    let l = live().await?;
    if !on {
        return overturn::resume(&l.log_path(), &l.svc, &l.login, state::now()).await;
    }
    let why = if why.trim().is_empty() { String::new() } else { super::actions::clean_reason(&why)? };
    l.svc.pause(true, &l.login, &why).await.map_err(|e| e.to_string())
}
