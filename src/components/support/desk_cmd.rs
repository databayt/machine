//! support — the commands of the live desk: one case's trace and attachments, the week's rollup, and the «يجاوب لوحده» switch.
//! The first three only read files Rust checks itself; the switch runs `loop.mjs auto-switch`, whose argument is one of three words.

use std::fs;

use super::{
    SupportError,
    attach::{Attachment, attachments_in},
    auto::{AutoStatus, auto_switch_args, parse_auto},
    config::{ACT_TIMEOUT, LOOP},
    last_json_line, parse_cases,
    reader::now_secs,
    run::{home, run_node_result},
    trace::{Rollup, TraceLine, rollup_in, trace_in},
    valid_id,
};

/// The week the rollup counts, in days.
const ROLLUP_DAYS: u32 = 7;

/// The school of a case, from `cases.json` (the web view never names a folder).
fn school_of(case_id: &str) -> Result<String, SupportError> {
    if !valid_id(case_id) {
        return Err(SupportError::Bad("bad-input".to_owned()));
    }
    let text = fs::read_to_string(home()?.join(".claude/state/support/cases.json")).unwrap_or_default();
    parse_cases(&text).cases.into_iter().find(|c| c.id == case_id).map(|c| c.school).filter(|s| valid_id(s)).ok_or_else(|| SupportError::Bad("not-ready".to_owned()))
}

/// `support_trace` — the stations a case passed, oldest first (empty when the loop wrote none).
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
pub(super) fn support_trace(case_id: String) -> Result<Vec<TraceLine>, SupportError> {
    trace_in(&school_of(&case_id)?, &case_id, &home()?)
}

/// `support_trace_rollup` — this week's answers by outcome.
#[tauri::command(async)]
pub(super) fn support_trace_rollup() -> Result<Rollup, SupportError> {
    let since = now_secs().saturating_sub(u64::from(ROLLUP_DAYS) * 86_400);
    Ok(rollup_in(&home()?, since, ROLLUP_DAYS))
}

/// `support_attachments` — the files the verdict would send with the reply (read-only).
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
pub(super) fn support_attachments(case_id: String) -> Result<Vec<Attachment>, SupportError> {
    attachments_in(&school_of(&case_id)?, &case_id, &home()?)
}

async fn auto_switch(action: &str) -> Result<AutoStatus, SupportError> {
    let out = run_node_result(LOOP, auto_switch_args(action)?, ACT_TIMEOUT).await?;
    last_json_line(&out).and_then(|l| parse_auto(&l)).ok_or_else(|| SupportError::Bad("failed".to_owned()))
}

/// `support_auto_status` — the switch and its mode (`live` or `shadow`).
#[tauri::command]
pub(super) async fn support_auto_status() -> Result<AutoStatus, SupportError> {
    auto_switch("status").await
}

/// `support_auto_set` — turns «يجاوب لوحده» on or off and answers with the new status.
#[tauri::command]
pub(super) async fn support_auto_set(on: bool) -> Result<AutoStatus, SupportError> {
    auto_switch(if on { "on" } else { "off" }).await
}
