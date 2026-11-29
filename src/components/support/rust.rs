//! support — the Support place's state and its few hands.
//!
//! Reads what kun's support loop writes (all under ~/.claude/state): `support/cases.json`, `support/bench.json`, `support/kb-today.json` and the run
//! truth of each `support:<job>` in `runs/`. A missing or broken file is an empty answer, never a panic: the loop may not have run yet.
//!
//! The commands that act run `node <kun>/scripts/support/<script>.mjs …` (or `job-run.sh`) with no shell, every argument one vector
//! entry, every name checked against a fixed list or a strict pattern first. `send` only asks the loop to print the exact
//! command for the person and mark the case; nothing here ever sends a `WhatsApp` message. Drafts are read (and opened in the
//! default editor) only from under `~/.cache/support`.

use std::{
    fs,
    path::{Path, PathBuf},
    process::Stdio,
    time::Duration,
};

use serde::Serialize;
use serde_json::Value;
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use tokio::process::Command;
use ts_rs::TS;

use crate::pack::{self, health};

/// The stages of a case, in the order they run.
pub const STAGES: [&str; 9] = ["ingest", "triage", "diagnose", "draft", "fix", "review", "send", "kb", "done"];
/// The lanes a stage can run on (and be pinned to).
pub const LANES: [&str; 7] = ["script", "server", "hermes", "free", "haiku", "claude", "human"];
/// The support jobs ("support:<job>" in the run ledger).
pub const JOBS: [&str; 6] = ["ingest", "sla", "promote", "digest", "ledger", "bench"];

const LOOP: &str = "loop.mjs";
const KB: &str = "kb.mjs";
const STATUS_TIMEOUT: Duration = Duration::from_secs(20);
const ACT_TIMEOUT: Duration = Duration::from_secs(60);
const RUN_TIMEOUT: Duration = Duration::from_secs(600);
/// The biggest draft the app reads, in bytes.
const MAX_DRAFT_BYTES: u64 = 64 * 1024;

#[derive(Debug, thiserror::Error)]
pub enum SupportError {
    #[error("{0}")]
    Bad(String),
    #[error("{0}")]
    Run(String),
}

impl Serialize for SupportError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

fn bad(m: &str) -> SupportError {
    SupportError::Bad(m.to_owned())
}

// ---------------------------------------------------------------------------------------------
// State: what the loop wrote
// ---------------------------------------------------------------------------------------------

/// One support case (a row of `cases.json`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Case {
    pub id: String,
    pub school: String,
    pub issue: Option<u32>,
    pub url: Option<String>,
    pub title: String,
    pub topic: String,
    pub stage: String,
    pub lane: String,
    pub tier: Option<u8>,
    pub opened_at: Option<String>,
    pub sla_due_at: Option<String>,
    /// `agent` or `human`.
    pub waiting_on: String,
    pub draft_path: Option<String>,
    pub updated_at: Option<String>,
    /// Set by the loop once `send <caseId>` ran for it (optional in the file).
    pub send_requested: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct CaseList {
    pub updated: Option<String>,
    pub cases: Vec<Case>,
}

/// A lane's bench score on one stage.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct LaneScore {
    pub lane: String,
    pub score: f64,
    pub n: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct StageBench {
    pub stage: String,
    pub holder: String,
    pub pinned: Option<String>,
    pub live_pass: Option<f64>,
    /// In the order of [`LANES`].
    pub lanes: Vec<LaneScore>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct BenchView {
    pub updated: Option<String>,
    /// In the order of [`STAGES`], unknown stages after them.
    pub stages: Vec<StageBench>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct KbEntry {
    pub id: String,
    pub symptom: String,
    pub guide_slug: String,
    pub status: String,
    pub created_at: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct KbView {
    pub date: Option<String>,
    pub entries: Vec<KbEntry>,
}

/// The last run of one support job, from the run ledger (`status` is `none` before its first run).
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct JobRun {
    /// The part after `support:`.
    pub job: String,
    pub status: String,
    pub ts: Option<String>,
    pub started: Option<String>,
    pub summary: String,
    pub needs_human: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct SupportState {
    pub cases: CaseList,
    pub bench: BenchView,
    pub kb: KbView,
    pub runs: Vec<JobRun>,
}

fn text_of(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

fn opt_text(v: &Value, key: &str) -> Option<String> {
    Some(text_of(v, key)).filter(|s| !s.is_empty())
}

fn parse_json(text: &str) -> Option<Value> {
    serde_json::from_str(text).ok().filter(Value::is_object)
}

/// `cases.json`: a row without an id is skipped, a wrong-typed field is empty.
#[must_use]
pub fn parse_cases(text: &str) -> CaseList {
    let Some(root) = parse_json(text) else { return CaseList::default() };
    let cases = root
        .get("cases")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|c| c.is_object())
        .map(|c| Case {
            id: text_of(c, "id"),
            school: text_of(c, "school"),
            issue: c.get("issue").and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok()),
            url: opt_text(c, "url"),
            title: text_of(c, "title"),
            topic: text_of(c, "topic"),
            stage: text_of(c, "stage"),
            lane: text_of(c, "lane"),
            tier: c.get("tier").and_then(Value::as_u64).and_then(|n| u8::try_from(n).ok()),
            opened_at: opt_text(c, "openedAt"),
            sla_due_at: opt_text(c, "slaDueAt"),
            waiting_on: text_of(c, "waitingOn"),
            draft_path: opt_text(c, "draftPath"),
            updated_at: opt_text(c, "updatedAt"),
            send_requested: c.get("sendRequested").and_then(Value::as_bool).unwrap_or(false),
        })
        .filter(|c| !c.id.is_empty())
        .collect();
    CaseList { updated: opt_text(&root, "updated"), cases }
}

/// `bench.json`.
#[must_use]
pub fn parse_bench(text: &str) -> BenchView {
    let Some(root) = parse_json(text) else { return BenchView::default() };
    let mut stages: Vec<StageBench> = root
        .get("stages")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, v)| v.is_object())
        .map(|(name, v)| {
            let scores = v.get("lanes").and_then(Value::as_object);
            let mut lanes: Vec<LaneScore> = scores
                .into_iter()
                .flatten()
                .filter(|(_, s)| s.is_object())
                .map(|(lane, s)| LaneScore {
                    lane: lane.clone(),
                    score: s.get("score").and_then(Value::as_f64).unwrap_or(0.0),
                    n: s.get("n").and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok()).unwrap_or(0),
                })
                .collect();
            lanes.sort_by_key(|l| (LANES.iter().position(|x| *x == l.lane).unwrap_or(LANES.len()), l.lane.clone()));
            StageBench {
                stage: name.clone(),
                holder: text_of(v, "holder"),
                pinned: opt_text(v, "pinned"),
                live_pass: v.get("livePass").and_then(Value::as_f64),
                lanes,
            }
        })
        .collect();
    stages.sort_by_key(|s| (STAGES.iter().position(|x| *x == s.stage).unwrap_or(STAGES.len()), s.stage.clone()));
    BenchView { updated: opt_text(&root, "updated"), stages }
}

/// `kb-today.json`.
#[must_use]
pub fn parse_kb(text: &str) -> KbView {
    let Some(root) = parse_json(text) else { return KbView::default() };
    let entries = root
        .get("entries")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|e| e.is_object())
        .map(|e| KbEntry {
            id: text_of(e, "id"),
            symptom: text_of(e, "symptom"),
            guide_slug: text_of(e, "guideSlug"),
            status: text_of(e, "status"),
            created_at: opt_text(e, "createdAt"),
        })
        .filter(|e| !e.id.is_empty())
        .collect();
    KbView { date: opt_text(&root, "date"), entries }
}

/// `runs/support:<job>.json`; `None` text (no file) is a job that never ran.
#[must_use]
pub fn parse_run(job: &str, text: Option<&str>) -> JobRun {
    let none = JobRun { job: job.to_owned(), status: "none".to_owned(), ..JobRun::default() };
    let Some(v) = text.and_then(parse_json) else { return none };
    let status = text_of(&v, "status");
    JobRun {
        job: job.to_owned(),
        status: if status.is_empty() { "none".to_owned() } else { status },
        ts: opt_text(&v, "ts"),
        started: opt_text(&v, "started"),
        summary: text_of(&v, "summary"),
        needs_human: v.get("needs_human").and_then(Value::as_bool).unwrap_or(false),
    }
}

/// Everything the place shows, from `<claude>/state`. Never fails.
#[must_use]
pub fn read_state(claude: &Path) -> SupportState {
    let read = |p: PathBuf| fs::read_to_string(p).ok();
    let dir = claude.join("state/support");
    SupportState {
        cases: read(dir.join("cases.json")).map(|t| parse_cases(&t)).unwrap_or_default(),
        bench: read(dir.join("bench.json")).map(|t| parse_bench(&t)).unwrap_or_default(),
        kb: read(dir.join("kb-today.json")).map(|t| parse_kb(&t)).unwrap_or_default(),
        runs: JOBS
            .iter()
            .map(|j| parse_run(j, read(claude.join(format!("state/runs/support:{j}.json"))).as_deref()))
            .collect(),
    }
}

// ---------------------------------------------------------------------------------------------
// Arguments: every name checked before it becomes an argument
// ---------------------------------------------------------------------------------------------

/// A case or knowledge-entry id: ASCII letters, digits, `.` `_` `-`, 1 to 80 characters, never starting with `-` or `.`.
#[must_use]
pub fn valid_id(s: &str) -> bool {
    (1..=80).contains(&s.len())
        && s.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
        && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        && !s.contains("..")
}

/// `loop.mjs pin <stage> <lane|clear>` (the closed stage `done` cannot be pinned).
///
/// # Errors
/// On a stage or lane that is not in the fixed lists.
pub fn pin_args(stage: &str, lane: &str) -> Result<Vec<String>, SupportError> {
    if stage == "done" || !STAGES.contains(&stage) {
        return Err(SupportError::Bad(format!("unknown stage `{stage}`")));
    }
    if lane != "clear" && !LANES.contains(&lane) {
        return Err(SupportError::Bad(format!("unknown lane `{lane}`")));
    }
    Ok(vec!["pin".to_owned(), stage.to_owned(), lane.to_owned()])
}

/// `loop.mjs send <caseId>`.
///
/// # Errors
/// On an id that is not a case id.
pub fn send_args(case_id: &str) -> Result<Vec<String>, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("case id is invalid"));
    }
    Ok(vec!["send".to_owned(), case_id.to_owned()])
}

/// `kb.mjs retire <id> --apply`.
///
/// # Errors
/// On an id that is not a knowledge-entry id.
pub fn retire_args(id: &str) -> Result<Vec<String>, SupportError> {
    if !valid_id(id) {
        return Err(bad("entry id is invalid"));
    }
    Ok(vec!["retire".to_owned(), id.to_owned(), "--apply".to_owned()])
}

/// The ledger name and the `loop.mjs` subcommand of a job (`support:sla` runs `loop.mjs sla`).
///
/// # Errors
/// On a job that is not one of [`JOBS`].
pub fn job_args(job: &str) -> Result<(String, Vec<String>), SupportError> {
    if !JOBS.contains(&job) {
        return Err(SupportError::Bad(format!("unknown job `{job}`")));
    }
    Ok((format!("support:{job}"), vec![job.to_owned()]))
}

/// A draft the app may read or open: a file under `<home>/.cache/support` (symlinks and `..` resolved first).
///
/// # Errors
/// When the path is outside that folder, is not a file, or is too big.
pub fn draft_in(path: &str, home: &Path) -> Result<PathBuf, SupportError> {
    let root = home.join(".cache/support").canonicalize().map_err(|_| bad("there are no drafts on this computer"))?;
    let real = Path::new(path).canonicalize().map_err(|_| bad("the draft was not found"))?;
    if !real.starts_with(&root) {
        return Err(bad("a draft must be under ~/.cache/support"));
    }
    let meta = fs::metadata(&real).map_err(|_| bad("the draft was not found"))?;
    if !meta.is_file() {
        return Err(bad("the draft is not a file"));
    }
    if meta.len() > MAX_DRAFT_BYTES {
        return Err(bad("the draft is too big to show"));
    }
    Ok(real)
}

/// Only an issue or page on the databayt GitHub opens from here.
#[must_use]
pub fn valid_issue_url(url: &str) -> bool {
    url.starts_with("https://github.com/databayt/") && url.len() <= 200 && !url.chars().any(|c| c.is_control() || c == ' ')
}

// ---------------------------------------------------------------------------------------------
// Running: no shell, GUI-safe PATH, killed with the app
// ---------------------------------------------------------------------------------------------

async fn spawn(program: PathBuf, args: Vec<String>, timeout: Duration, home: &Path) -> Result<String, SupportError> {
    let dirs = crate::driver::search_dirs();
    let mut cmd = Command::new(program);
    cmd.args(args)
        .current_dir(home)
        .env("PATH", crate::driver::run_path(&dirs))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let out = tokio::time::timeout(timeout, cmd.output())
        .await
        .map_err(|_| SupportError::Run(format!("timed out after {} s", timeout.as_secs())))?
        .map_err(|e| SupportError::Run(format!("could not run: {e}")))?;
    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_owned();
    if out.status.success() {
        return Ok(stdout);
    }
    let err = String::from_utf8_lossy(&out.stderr);
    let line = err.lines().rev().chain(stdout.lines().rev()).find(|l| !l.trim().is_empty()).unwrap_or("no output");
    Err(SupportError::Run(line.trim().to_owned()))
}

fn node() -> Result<PathBuf, SupportError> {
    crate::driver::search_dirs()
        .iter()
        .map(|d| d.join("node"))
        .find(|p| p.is_file())
        .ok_or_else(|| SupportError::Run("node was not found on this computer".to_owned()))
}

/// The checked absolute path of `<kun>/scripts/support/<script>` (only that folder is allowed).
fn script(kun: &Path, home: &Path, name: &str) -> Result<String, SupportError> {
    let argv = vec!["node".to_owned(), kun.join("scripts/support").join(name).display().to_string()];
    let checked = health::safe_argv_under(&argv, home, &[kun.join("scripts/support")])
        .map_err(|_| SupportError::Run("the support tools are not installed (kun/scripts/support)".to_owned()))?;
    Ok(checked[1].clone())
}

fn env_dirs() -> Result<(PathBuf, PathBuf), SupportError> {
    let kun = pack::kun_dir().map_err(|e| SupportError::Run(e.to_string()))?;
    let home = dirs::home_dir().ok_or_else(|| SupportError::Run("could not find the home folder".to_owned()))?;
    Ok((kun, home))
}

async fn run_node(name: &str, args: Vec<String>, timeout: Duration) -> Result<String, SupportError> {
    let (kun, home) = env_dirs()?;
    let file = script(&kun, &home, name)?;
    let mut full = vec![file];
    full.extend(args);
    spawn(node()?, full, timeout, &home).await
}

/// `support_state` — the cases, the bench, today's knowledge and each job's last run.
#[tauri::command]
fn support_state() -> SupportState {
    dirs::home_dir().map(|h| read_state(&h.join(".claude"))).unwrap_or_default()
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
    let (name, sub) = job_args(&job)?;
    let (kun, home) = env_dirs()?;
    let wrapper = home.join(".claude/bin/job-run.sh");
    if !wrapper.is_file() {
        return Err(SupportError::Run("job-run.sh is not installed (~/.claude/bin)".to_owned()));
    }
    let loop_path = script(&kun, &home, LOOP)?;
    let bash = crate::driver::search_dirs()
        .iter()
        .map(|d| d.join("bash"))
        .chain(std::iter::once(PathBuf::from("/bin/bash")))
        .find(|p| p.is_file())
        .ok_or_else(|| SupportError::Run("bash was not found on this computer".to_owned()))?;
    let mut args = vec![wrapper.display().to_string(), name, "--".to_owned(), "node".to_owned(), loop_path];
    args.extend(sub);
    spawn(bash, args, RUN_TIMEOUT, &home).await
}

/// `support_draft` — the text of a draft under `~/.cache/support`.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
fn support_draft(path: String) -> Result<String, SupportError> {
    let home = dirs::home_dir().ok_or_else(|| SupportError::Run("could not find the home folder".to_owned()))?;
    let real = draft_in(&path, &home)?;
    fs::read_to_string(real).map_err(|e| SupportError::Run(format!("could not read the draft: {e}")))
}

/// `support_edit` — opens a draft in the default editor.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
fn support_edit(path: String) -> Result<(), SupportError> {
    let home = dirs::home_dir().ok_or_else(|| SupportError::Run("could not find the home folder".to_owned()))?;
    let real = draft_in(&path, &home)?;
    let mut cmd = if cfg!(target_os = "macos") {
        std::process::Command::new("/usr/bin/open")
    } else if cfg!(windows) {
        let mut c = std::process::Command::new("cmd");
        c.args(["/C", "start", ""]);
        c
    } else {
        std::process::Command::new("xdg-open")
    };
    cmd.arg(real).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    cmd.spawn().map(|_| ()).map_err(|e| SupportError::Run(format!("could not open the editor: {e}")))
}

/// `support_open_issue` — opens a databayt GitHub link in the browser.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
fn support_open_issue(url: String) -> Result<(), SupportError> {
    if !valid_issue_url(&url) {
        return Err(bad("only databayt GitHub links open from here"));
    }
    crate::brain::providers::open_url(&url).map_err(SupportError::Run)
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("support")
        .invoke_handler(tauri::generate_handler![
            support_state, support_status, support_pin, support_send, support_kb_retire, support_run, support_draft, support_edit,
            support_open_issue
        ])
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
