//! The commands of the `reports` plugin: the human's `take` and `reject` (they act on GitHub whatever the auto switches say, because
//! a person decided) and `judge_now`, one tick on demand.

use tauri::{Runtime, ipc::Invoke};

use super::{
    act::{self, plan_reject, plan_take},
    config::{self, Config},
    github::login,
    tick::tick,
    types::Summary,
};

const REASON_MAX: usize = 500;

fn judge() -> Result<(Config, std::path::PathBuf), String> {
    config::load().ok_or_else(|| "the report judge is off on this computer".to_owned())
}

/// A repo of the judge's list and an issue number, or why not.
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

/// `take` — accept a report: labels, the comment, and the fix run.
#[tauri::command]
async fn take(repo: String, number: u32) -> Result<(), String> {
    let (cfg, _) = judge()?;
    check(&cfg, &repo, number)?;
    let who = login().await?;
    act::ensure_labels(&repo).await;
    act::run(&plan_take(&cfg, &repo, number, &who), &cfg).await
}

/// `reject` — close a report as not planned, with the person's reason.
#[tauri::command]
async fn reject(repo: String, number: u32, reason: String) -> Result<(), String> {
    let (cfg, _) = judge()?;
    check(&cfg, &repo, number)?;
    let reason = clean_reason(&reason)?;
    let who = login().await?;
    act::run(&plan_reject(&repo, number, &who, &reason), &cfg).await
}

/// `judge_now` — one tick on demand; what it did.
#[tauri::command]
async fn judge_now() -> Result<Summary, String> {
    let (cfg, log) = judge()?;
    Ok(tick(&cfg, &log).await)
}

pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![take, reject, judge_now]
}
