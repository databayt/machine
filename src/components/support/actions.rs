use std::{fs, process::Stdio};

use tauri::{AppHandle, Runtime, ipc::Invoke};
use tokio::process::Command;

use super::{
    channels::channels_in,
    gaps::gaps_in,
    guides::{guides_in, videos_in},
    help_types::{Channel, Gap, HelpGuide, HelpVideo, Report},
    config::{ACT_TIMEOUT, KB, LOOP, MAX_INDEX_BYTES, RUN_TIMEOUT, STATUS_TIMEOUT},
    outcome::{Outcome, parse_outcome},
    parse::{bad, parse_guides, parse_wa_chats},
    queries::{draft_in, formula_in, read_scorecard, read_state_with, reading_in},
    reader,
    run::{home, run_ledger, run_node, run_node_result},
    send::{self, Approval, FixApplied, FixDry, FixView, SendPreview},
    watch,
    types::{GuideSlug, Scorecard, SupportError, SupportState, WaChat},
    validation::{
        close_args, kb_input, kb_input_path, kbdraft_args, mark_args, pin_args, pull_args,
        retire_args, scorecard_args, send_args, valid_issue_url,
    },
};
use crate::pack;

/// `support_state` — the cases, the bench, today's knowledge and each job's last run.
#[tauri::command(async)]
pub(super) fn support_state() -> SupportState {
    dirs::home_dir().map(|h| read_state_with(&h.join(".claude"), &reader::gates_now(), reader::now_secs())).unwrap_or_default()
}

/// `support_watch` — `on` leases the state: it is read every half minute and `support://live` carries it when it changed.
#[tauri::command]
async fn support_watch<R: Runtime>(app: AppHandle<R>, on: bool) {
    watch::set(&app, on);
}

/// `support_groups_set` — turns "read the school groups" on or off. Turning it on reads without waiting for the next tick.
#[tauri::command(async)]
fn support_groups_set(on: bool) -> Result<(), SupportError> {
    let dir = pack::machine_dir().map_err(|e| SupportError::Run(e.to_string()))?;
    reader::set_reading_in(&dir, on, reader::now_secs()).map_err(|e| SupportError::Run(format!("could not save the setting: {e}")))?;
    if on {
        reader::kick();
    }
    Ok(())
}

/// `support_open_access` — opens System Settings at Privacy & Security → Full Disk Access (macOS only; the address is fixed).
#[tauri::command(async)]
fn support_open_access() -> Result<(), SupportError> {
    if !cfg!(target_os = "macos") {
        return Err(bad("Full Disk Access is a macOS setting"));
    }
    let status = crate::quiet::hidden(std::process::Command::new("/usr/bin/open"))
        .arg(reader::FULL_DISK_ACCESS)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map_err(|e| SupportError::Run(format!("could not open System Settings: {e}")))?;
    if status.success() { Ok(()) } else { Err(SupportError::Run("System Settings did not open".to_owned())) }
}

/// `support_status` — what `loop.mjs status` prints.
#[tauri::command]
async fn support_status() -> Result<String, SupportError> {
    run_node(LOOP, vec!["status".to_owned()], STATUS_TIMEOUT).await
}

/// `support_pin` — pins a stage to a lane (or clears the pin).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_pin(stage: String, lane: String) -> Result<String, SupportError> {
    run_node(LOOP, pin_args(&stage, &lane)?, ACT_TIMEOUT).await
}

/// `support_send` — asks the loop for the exact send command and marks the case; sends nothing.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_send(case_id: String) -> Result<String, SupportError> {
    run_node(LOOP, send_args(&case_id)?, ACT_TIMEOUT).await
}

/// `support_send_preview` — the exact text that would go out, the chat it goes to and whether the Mac could send it now. Sends nothing.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_send_preview(case_id: String) -> Result<SendPreview, SupportError> {
    send::preview(&case_id).await
}

/// `support_send_approve` — a person's yes to exactly the previewed text (its hash); the reply goes out once the Mac is free.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_send_approve(case_id: String, hash: String) -> Result<Approval, SupportError> {
    send::approve(&case_id, &hash).await
}

/// `support_send_cancel` — takes an approval back.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_send_cancel(case_id: String) -> Result<(), SupportError> {
    send::cancel(&case_id).await
}

/// `support_send_clear` — a person looked at the group after a send ended unknown.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_send_clear(case_id: String) -> Result<(), SupportError> {
    send::clear_unknown(&case_id).await
}

/// `support_fix_proposal` — the fix the loop proposed for a case (names looked up on this Mac), or nothing.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn support_fix_proposal(case_id: String) -> Result<Option<FixView>, SupportError> {
    send::proposal_of(&case_id)
}

/// `support_fix_dry` — the dry run of that fix: only reads, and says what would change.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_fix_dry(case_id: String) -> Result<FixDry, SupportError> {
    send::fix_dry(&case_id).await
}

/// `support_fix_apply` — applies the proposed fix, bound to the hash of the dry run the person saw.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_fix_apply(case_id: String, hash: String) -> Result<FixApplied, SupportError> {
    send::fix_apply(&case_id, &hash).await
}

/// `support_kb_retire` — retires one knowledge entry (the UI asks first).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_kb_retire(id: String) -> Result<String, SupportError> {
    run_node(KB, retire_args(&id)?, ACT_TIMEOUT).await
}

/// `support_run` — "Run now": the job through `job-run.sh`, so the run ledger records it.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_run(job: String) -> Result<String, SupportError> {
    // The timer reads the groups through the same job: one ingest at a time.
    let _held = if job == "ingest" {
        Some(reader::INGEST.enter().ok_or_else(|| SupportError::Run("ingest is already running".to_owned()))?)
    } else {
        None
    };
    run_ledger(&job).await
}

/// `support_draft` — the text of a draft under `~/.cache/support`.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn support_draft(path: String) -> Result<String, SupportError> {
    let home = dirs::home_dir().ok_or_else(|| SupportError::Run("could not find the home folder".to_owned()))?;
    let real = draft_in(&path, &home)?;
    fs::read_to_string(real).map_err(|e| SupportError::Run(format!("could not read the draft: {e}")))
}

/// `support_reading` — what the Mac read from a case's media (Markdown), or nothing when it has not yet.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn support_reading(case_id: String) -> Result<Option<String>, SupportError> {
    let home = dirs::home_dir().ok_or_else(|| SupportError::Run("could not find the home folder".to_owned()))?;
    reading_in(&case_id, &home.join(".claude"), &home)
}

/// `support_formula` — the English formula the classifier wrote for a case (Markdown), or nothing when there is none.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn support_formula(case_id: String) -> Result<Option<String>, SupportError> {
    let home = dirs::home_dir().ok_or_else(|| SupportError::Run("could not find the home folder".to_owned()))?;
    formula_in(&case_id, &home.join(".claude"), &home)
}

/// `support_edit` — opens a draft in the default editor.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn support_edit(path: String) -> Result<(), SupportError> {
    let home = dirs::home_dir().ok_or_else(|| SupportError::Run("could not find the home folder".to_owned()))?;
    let real = draft_in(&path, &home)?;
    let mut cmd = if cfg!(target_os = "macos") {
        crate::quiet::hidden(std::process::Command::new("/usr/bin/open"))
    } else if cfg!(windows) {
        let mut c = crate::quiet::hidden(std::process::Command::new("cmd"));
        c.args(["/C", "start", ""]);
        c
    } else {
        crate::quiet::hidden(std::process::Command::new("xdg-open"))
    };
    cmd.arg(real).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    cmd.spawn().map(|_| ()).map_err(|e| SupportError::Run(format!("could not open the editor: {e}")))
}

/// `support_open_issue` — opens a databayt GitHub link in the browser.
#[tauri::command(async)]
#[allow(clippy::needless_pass_by_value)]
fn support_open_issue(url: String) -> Result<(), SupportError> {
    if !valid_issue_url(&url) {
        return Err(bad("only databayt GitHub links open from here"));
    }
    crate::model::providers::open_url(&url).map_err(SupportError::Run)
}

/// `support_pull` — the cases from GitHub into `cases.json` (works without `WhatsApp`).
#[tauri::command]
async fn support_pull() -> Result<String, SupportError> {
    run_node(LOOP, pull_args(), RUN_TIMEOUT).await
}

/// `support_close` — records who closed a case; resolves with what the loop answered (`ok`, `posted`, why it refused).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_close(case_id: String, by: String, note: Option<String>) -> Result<Outcome, SupportError> {
    run_node_result(LOOP, close_args(&case_id, &by, note.as_deref())?, ACT_TIMEOUT).await.map(|out| parse_outcome(&out))
}

/// `support_mark` — Abdout's quality mark on a closed case.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_mark(case_id: String, mark: String) -> Result<Outcome, SupportError> {
    run_node_result(LOOP, mark_args(&case_id, &mark)?, ACT_TIMEOUT).await.map(|out| parse_outcome(&out))
}

/// `support_kb_draft` — writes the entry under `~/.cache/support/kb-input` and has the loop scrub it into a draft (never the DB).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_kb_draft(case_id: String, symptom: String, keywords: Vec<String>, answer_ar: String, answer_en: String, guide_slug: String) -> Result<Outcome, SupportError> {
    let entry = kb_input(&symptom, &keywords, &answer_ar, &answer_en, &guide_slug)?;
    let home = home()?;
    let path = kb_input_path(&home, &case_id)?;
    let body = serde_json::to_string_pretty(&entry).map_err(|e| SupportError::Run(e.to_string()))?;
    fs::write(&path, body).map_err(|e| SupportError::Run(format!("could not write the entry: {e}")))?;
    let args = kbdraft_args(&case_id, &path, &home)?;
    run_node_result(LOOP, args, ACT_TIMEOUT).await.map(|out| parse_outcome(&out))
}

/// `support_guide_slugs` — the guide slugs a knowledge entry can point at (none when hogwarts is not on this computer).
#[tauri::command(async)]
fn support_guide_slugs() -> Vec<GuideSlug> {
    let Some(path) = dirs::home_dir().map(|h| h.join("hogwarts/src/components/chatbot/support-index.json")) else { return Vec::new() };
    match fs::metadata(&path) {
        Ok(m) if m.is_file() && m.len() <= MAX_INDEX_BYTES => fs::read_to_string(path).map(|t| parse_guides(&t)).unwrap_or_default(),
        _ => Vec::new(),
    }
}

/// `support_scorecard` — the scorecard on disk (empty before the first compute).
#[tauri::command(async)]
fn support_scorecard() -> Scorecard {
    dirs::home_dir().map(|h| read_scorecard(&h.join(".claude"))).unwrap_or_default()
}

/// `support_scorecard_compute` — has the loop recompute the scorecard, then reads it.
#[tauri::command]
async fn support_scorecard_compute() -> Result<Scorecard, SupportError> {
    run_node(LOOP, scorecard_args(), RUN_TIMEOUT).await?;
    Ok(support_scorecard())
}

/// `support_wa_chats` — this Mac's `WhatsApp` chats, most recent first, read-only from `WhatsApp` Desktop's
/// local database. Empty off macOS or when `WhatsApp` Desktop is not here; an error when macOS refuses
/// the read (Kun then needs Full Disk Access).
#[tauri::command]
async fn support_wa_chats() -> Result<Vec<WaChat>, SupportError> {
    if !cfg!(target_os = "macos") {
        return Ok(Vec::new());
    }
    let Some(home) = dirs::home_dir() else {
        return Ok(Vec::new());
    };
    let db = home.join("Library/Group Containers/group.net.whatsapp.WhatsApp.shared/ChatStorage.sqlite");
    if !db.is_file() {
        return Ok(Vec::new());
    }
    let uri = format!("file:{}?mode=ro", db.display());
    let out = crate::quiet::hidden(Command::new("/usr/bin/sqlite3"))
        .args([
            "-separator",
            "\u{1f}",
            &uri,
            "SELECT Z_PK, ZPARTNERNAME, ZSESSIONTYPE FROM ZWACHATSESSION WHERE ZPARTNERNAME IS NOT NULL AND ZPARTNERNAME != '' AND ZSESSIONTYPE IN (0, 1) ORDER BY ZLASTMESSAGEDATE DESC LIMIT 300;",
        ])
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .output()
        .await
        .map_err(|e| SupportError::Run(format!("sqlite3: {e}")))?;
    if !out.status.success() {
        return Err(SupportError::Run(String::from_utf8_lossy(&out.stderr).trim().chars().take(300).collect()));
    }
    Ok(parse_wa_chats(&String::from_utf8_lossy(&out.stdout)))
}

/// `support_channels` — the four doors of the support line: whether each works, what it got in the last day and its latest ten
/// messages (scrubbed and masked; no names or numbers).
#[tauri::command(async)]
fn support_channels() -> Vec<Channel> {
    dirs::home_dir().map(|h| channels_in(&h, reader::now_secs())).unwrap_or_default()
}

/// `support_guides` — the help-center support guides (hogwarts `content/docs-{ar,en}/support`) and the videos their flows have.
#[tauri::command(async)]
fn support_guides() -> Vec<HelpGuide> {
    dirs::home_dir().map(|h| guides_in(&h)).unwrap_or_default()
}

/// `support_videos` — the help videos of the hogwarts media manifest: poster, mp4 on the CDN and the guides that show each.
#[tauri::command(async)]
fn support_videos() -> Vec<HelpVideo> {
    dirs::home_dir().map(|h| videos_in(&h)).unwrap_or_default()
}

/// `support_gaps` — the questions triage found no knowledge entry for, grouped, biggest first.
#[tauri::command(async)]
fn support_gaps() -> Vec<Gap> {
    dirs::home_dir().map(|h| gaps_in(&h)).unwrap_or_default()
}

/// `support_reports` — the user reports on GitHub in one state: `open`, `accepted` or `fixing`. Read-only.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_reports(state: String) -> Result<Vec<Report>, SupportError> {
    super::reports::reports_of(&state).await
}

/// This feature's commands. They stay private to the file: Tauri exports a crate-wide macro for any other
/// visibility, and two features may both have a `list`.
pub(super) fn handler<R: Runtime>() -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![support_state, support_watch, support_status, support_pin, support_send, support_kb_retire, support_run, support_draft, support_reading, support_formula, support_edit, support_open_issue, support_pull, support_close, support_mark, support_kb_draft, support_guide_slugs, support_scorecard, support_scorecard_compute, support_wa_chats, support_groups_set, support_open_access, support_send_preview, support_send_approve, support_send_cancel, support_send_clear, support_fix_proposal, support_fix_dry, support_fix_apply, support_channels, support_guides, support_videos, support_gaps, support_reports]
}
