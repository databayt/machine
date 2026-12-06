//! gabriel — the boundary to Jibril, kun's planner.
//!
//! Machine never plans itself: it calls kun's `gabriel.mjs plan` (the planner calls a model there, not
//! here), shows the preview, and opens issues only when the person presses Accept. Everything goes through
//! three commands: `gabriel_plan` (a dry run, saved under `~/.kun/machine/plans/<id>.json`), `gabriel_open`
//! (replays exactly the previewed steps with `--steps-file`, no second model call) and `gabriel_status`.
//! The script runs as argv, never through a shell, with a timeout and `kill_on_drop`; parsing is pure.

use std::{
    fs, io,
    path::{Path, PathBuf},
    process::Stdio,
    sync::atomic::{AtomicU64, Ordering},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use serde_json::Value;

// Forward declarations for types used in intelligence contracts
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TaskSpec {
    pub title: String,
    pub context: String,
    pub references: Vec<String>,
    pub constraints: String,
    pub deliverable: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub actions: Option<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub auto_apply: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub provider: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub formula: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TaskSource {
    pub authority: Authority,
}
use sha2::{Digest, Sha256};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
use tokio::process::Command;
use ts_rs::TS;

/// The planner calls a model.
const PLAN_TIMEOUT: Duration = Duration::from_mins(5);
/// Opening replays saved steps and creates issues: no model.
const OPEN_TIMEOUT: Duration = Duration::from_mins(3);
const STATUS_TIMEOUT: Duration = Duration::from_mins(1);
const MAX_ASK_CHARS: usize = 4000;
/// How much of a failing run's output is shown.
const MAX_DETAIL: usize = 600;

/// One planned step as the preview shows it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct PlanStep {
    pub n: u32,
    pub title: String,
    #[serde(default)]
    pub acceptance: String,
    #[serde(default)]
    pub dept: String,
    #[serde(default)]
    pub sub: Option<String>,
    #[serde(default)]
    pub formula: Option<String>,
    #[serde(default)]
    pub lane: String,
    #[serde(default)]
    pub repo: String,
    /// The `n` of the steps this one waits for.
    #[serde(default)]
    pub deps: Vec<u32>,
    /// Set when only the owner can do the step.
    #[serde(default)]
    pub needs_owner: Option<String>,
}

/// The dry run: what Accept would open. An empty `id` means the planner refused (`errors` says why).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct PlanPreview {
    pub id: String,
    pub ask: String,
    pub repo: Option<String>,
    pub steps: Vec<PlanStep>,
    /// Indexes into `steps`, in the order they run.
    pub order: Vec<u32>,
    pub errors: Vec<String>,
}

/// One issue opened for a step.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct OpenedStep {
    pub n: u32,
    #[serde(rename = "ref")]
    #[ts(rename = "ref")]
    pub reference: String,
    #[serde(default)]
    pub needs_owner: Option<String>,
}

/// What Accept opened: the parent issue and one child per step.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct PlanOpened {
    pub parent: String,
    pub url: String,
    pub steps: Vec<OpenedStep>,
}

/// One child issue of a plan.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct ChildRow {
    #[serde(rename = "ref")]
    #[ts(rename = "ref")]
    pub reference: String,
    pub title: String,
    /// `closed`, `needs-owner`, `running`, `review`, `blocked` or `ready`.
    pub state: String,
    #[serde(default)]
    pub dept: String,
    #[serde(default)]
    pub sub: Option<String>,
    #[serde(default)]
    pub lane: String,
    #[serde(default)]
    pub blocked_by: Vec<String>,
}

/// How far a plan has got.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct PlanStatus {
    pub parent: String,
    pub closed: u32,
    pub total: u32,
    pub parent_closed: bool,
    pub children: Vec<ChildRow>,
}

// ── intelligence contracts ─────────────────────────────────────────────────────

/// A common representation of work entering Machine, regardless of origin.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/intelligence.ts", rename_all = "camelCase")]
pub struct WorkIntent {
    pub version: i32,
    pub id: String,
    pub origin: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_ref: Option<String>,
    pub actor: Actor,
    pub original: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub corrected: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub spec: Option<TaskSpec>,
    pub objective: String,
    pub status: WorkStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_id: Option<String>,
    pub context_refs: Vec<ContextReference>,
}

/// The identity that initiated the work.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct Actor {
    pub id: String,
    pub role: String,
    pub authority: Authority,
}

/// Authority level for the actor.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
#[serde(rename_all = "lowercase")]
pub enum Authority {
    User,
    System,
    Delegate,
}

/// Work status.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
#[serde(rename_all = "lowercase")]
pub enum WorkStatus {
    Draft,
    Proposed,
    Accepted,
    Rejected,
}

/// A structured snapshot of the current operating situation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/intelligence.ts", rename_all = "camelCase")]
pub struct AwarenessContext {
    pub ts: String,
    pub profile: AwarenessProfile,
    pub workspace: AwarenessWorkspace,
    pub active_work: AwarenessActiveWork,
    pub environment: std::collections::HashMap<String, serde_json::Value>,
    pub recent_events: Vec<String>,
}

/// Current user profile and active department context.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct AwarenessProfile {
    pub login: String,
    pub dept: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sub: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mandate: Option<String>,
}

/// The physical/digital workspace in scope.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct AwarenessWorkspace {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repo: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub block: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub branch: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
}

/// Current active work items from GitHub.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
pub struct AwarenessActiveWork {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub issue: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_issue: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
}

/// Identifies a piece of information used for context, its source, and authority.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "gabriel/intelligence.ts", rename_all = "camelCase")]
pub struct ContextReference {
    pub id: String,
    pub kind: String,
    pub source: String,
    pub authority: Authority,
    pub reason: String,
    pub classification: ContextClassification,
    pub ts: String,
}

/// Data classification.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export, export_to = "gabriel/types.ts", rename_all = "camelCase")]
#[serde(rename_all = "lowercase")]
pub enum ContextClassification {
    Public,
    Internal,
    Private,
    Sensitive,
}

#[derive(Debug, thiserror::Error)]
pub enum GabrielError {
    #[error("the ask must be 1 to 4000 characters")]
    BadAsk,
    #[error("the repo is not a valid name")]
    BadRepo,
    #[error("the plan id is invalid")]
    BadId,
    #[error("the plan reference is invalid")]
    BadParent,
    #[error("that plan is gone; ask again")]
    NoPlan,
    #[error("kun has no planner here ({0})")]
    NoPlanner(String),
    #[error("node is not installed")]
    NoNode,
    #[error("could not start the planner: {0}")]
    Spawn(String),
    #[error("the planner took longer than {0} seconds and was stopped")]
    Timeout(u64),
    #[error("the planner failed: {0}")]
    Failed(String),
    #[error("the planner answered something unreadable: {0}")]
    Parse(String),
    #[error("could not find the home folder")]
    NoHome,
    #[error("{0}")]
    Io(#[from] io::Error),
}

impl Serialize for GabrielError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

// ── pure: validation ────────────────────────────────────────────────────────

/// The ask, trimmed: 1 to 4000 characters. A bare `next` or `status` is refused: the script would read it as a subcommand.
pub(crate) fn clean_ask(raw: &str) -> Result<String, GabrielError> {
    let t = raw.trim();
    let n = t.chars().count();
    if n == 0 || n > MAX_ASK_CHARS || matches!(t, "next" | "status") {
        return Err(GabrielError::BadAsk);
    }
    Ok(t.to_owned())
}

/// A repo name: `^[A-Za-z0-9_.-]{1,64}$`.
pub(crate) fn valid_repo(repo: &str) -> bool {
    (1..=64).contains(&repo.len()) && repo.chars().all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c))
}

/// A parent reference: `^[A-Za-z0-9_.-]+#[0-9]+$` (`kun#9`).
pub(crate) fn valid_parent(parent: &str) -> bool {
    let Some((repo, num)) = parent.split_once('#') else { return false };
    !repo.is_empty()
        && repo.len() <= 64
        && repo.chars().all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c))
        && !num.is_empty()
        && num.len() <= 9
        && num.chars().all(|c| c.is_ascii_digit())
}

/// A saved plan's id: the 16 hex characters `new_id` makes.
pub(crate) fn valid_plan_id(id: &str) -> bool {
    id.len() == 16 && id.chars().all(|c| c.is_ascii_digit() || ('a'..='f').contains(&c))
}

/// The arguments after the script for `plan`: flags first, then `--` and the ask, so an ask that starts
/// with dashes is never read as a flag.
pub(crate) fn plan_args(ask: &str, repo: Option<&str>, dry: bool, steps_file: Option<&Path>) -> Vec<String> {
    let mut a = vec!["plan".to_owned()];
    if let Some(r) = repo {
        a.extend(["--repo".into(), r.into()]);
    }
    if let Some(f) = steps_file {
        a.extend(["--steps-file".into(), f.to_string_lossy().into_owned()]);
    }
    if dry {
        a.push("--dry".into());
    }
    a.extend(["--json".into(), "--".into(), ask.into()]);
    a
}

/// The arguments after the script for `plan status`.
pub(crate) fn status_args(parent: &str) -> Vec<String> {
    ["plan", "status", "--json", "--", parent].map(String::from).to_vec()
}

// ── pure: parsing ───────────────────────────────────────────────────────────

/// The planner's answer is the last non-empty line of stdout; earlier lines may be noise.
fn last_json(stdout: &str) -> Result<Value, GabrielError> {
    let line = stdout.lines().rev().map(str::trim).find(|l| !l.is_empty()).ok_or_else(|| GabrielError::Parse("empty output".into()))?;
    serde_json::from_str(line).map_err(|e| GabrielError::Parse(e.to_string()))
}

fn errors_of(v: &Value) -> Vec<String> {
    let found: Vec<String> = v["errors"].as_array().map(|a| a.iter().filter_map(|e| e.as_str().map(str::to_owned)).collect()).unwrap_or_default();
    if found.is_empty() { vec!["the planner refused without saying why".into()] } else { found }
}

fn field<T: serde::de::DeserializeOwned + Default>(v: &Value, key: &str) -> Result<T, GabrielError> {
    match v.get(key) {
        None | Some(Value::Null) => Ok(T::default()),
        Some(x) => serde_json::from_value(x.clone()).map_err(|e| GabrielError::Parse(format!("{key}: {e}"))),
    }
}

/// What `parse_preview` found: the preview (with an empty `id`) and the exact steps array to save.
#[derive(Debug)]
pub(crate) struct Parsed {
    pub preview: PlanPreview,
    pub raw: Option<Value>,
}

/// A dry run's stdout. `ok:false` is a preview with the errors, not an `Err`.
pub(crate) fn parse_preview(stdout: &str) -> Result<Parsed, GabrielError> {
    let v = last_json(stdout)?;
    let ask: String = field(&v, "ask")?;
    let repo = v["repo"].as_str().map(str::to_owned);
    if v["ok"] != true {
        let preview = PlanPreview { ask, repo, errors: errors_of(&v), ..PlanPreview::default() };
        return Ok(Parsed { preview, raw: None });
    }
    let preview = PlanPreview { id: String::new(), ask, repo, steps: field(&v, "steps")?, order: field(&v, "order")?, errors: Vec::new() };
    let raw = v.get("raw").filter(|r| r.is_array()).cloned();
    Ok(Parsed { preview, raw })
}

/// An open run's stdout.
pub(crate) fn parse_opened(stdout: &str) -> Result<PlanOpened, GabrielError> {
    let v = last_json(stdout)?;
    if v["ok"] != true {
        return Err(GabrielError::Failed(errors_of(&v).join("; ")));
    }
    Ok(PlanOpened {
        parent: v["parent"].as_str().ok_or_else(|| GabrielError::Parse("no parent".into()))?.to_owned(),
        url: field(&v, "url")?,
        steps: field(&v, "steps")?,
    })
}

/// A status run's stdout.
pub(crate) fn parse_status(stdout: &str) -> Result<PlanStatus, GabrielError> {
    let v = last_json(stdout)?;
    if v["ok"] != true {
        return Err(GabrielError::Failed(errors_of(&v).join("; ")));
    }
    Ok(PlanStatus {
        parent: v["parent"].as_str().ok_or_else(|| GabrielError::Parse("no parent".into()))?.to_owned(),
        closed: field(&v, "closed")?,
        total: field(&v, "total")?,
        parent_closed: field(&v, "parentClosed")?,
        children: field(&v, "children")?,
    })
}

// ── saved plans ─────────────────────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize)]
struct Saved {
    ask: String,
    repo: Option<String>,
    raw: Value,
}

fn plans_dir() -> Result<PathBuf, GabrielError> {
    match std::env::var_os("KUN_HOME") {
        Some(p) if !p.is_empty() => Ok(PathBuf::from(p).join("machine/plans")),
        _ => dirs::home_dir().map(|h| h.join(".kun/machine/plans")).ok_or(GabrielError::NoHome),
    }
}

static COUNTER: AtomicU64 = AtomicU64::new(0);

/// 16 hex characters: a hash of the clock, the process and a counter. An id names a file, it is not a secret.
fn new_id() -> String {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let mut h = Sha256::new();
    h.update(nanos.to_le_bytes());
    h.update(std::process::id().to_le_bytes());
    h.update(COUNTER.fetch_add(1, Ordering::Relaxed).to_le_bytes());
    h.finalize().iter().take(8).map(|b| hex(*b)).collect()
}

fn hex(b: u8) -> String {
    const D: &[u8; 16] = b"0123456789abcdef";
    [D[usize::from(b >> 4)], D[usize::from(b & 15)]].iter().map(|c| char::from(*c)).collect()
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), GabrielError> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

/// Saves the preview's exact steps; returns the id.
pub(crate) fn save_plan(dir: &Path, ask: &str, repo: Option<&str>, raw: Value) -> Result<String, GabrielError> {
    fs::create_dir_all(dir)?;
    let id = new_id();
    let saved = Saved { ask: ask.to_owned(), repo: repo.map(str::to_owned), raw };
    let json = serde_json::to_vec_pretty(&saved).map_err(|e| GabrielError::Parse(e.to_string()))?;
    write_atomic(&dir.join(format!("{id}.json")), &json)?;
    Ok(id)
}

fn load_plan(dir: &Path, id: &str) -> Result<Saved, GabrielError> {
    if !valid_plan_id(id) {
        return Err(GabrielError::BadId);
    }
    match fs::read_to_string(dir.join(format!("{id}.json"))) {
        Ok(s) => serde_json::from_str(&s).map_err(|e| GabrielError::Parse(e.to_string())),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Err(GabrielError::NoPlan),
        Err(e) => Err(e.into()),
    }
}

// ── running the script ──────────────────────────────────────────────────────

fn script() -> Result<PathBuf, GabrielError> {
    let path = crate::engine::kun_dir().join(".claude/scripts/gabriel.mjs");
    if path.is_file() { Ok(path) } else { Err(GabrielError::NoPlanner(path.display().to_string())) }
}

/// Runs `node gabriel.mjs <args>` in the kun folder. Returns stdout and whether it exited 0 (`ok:false`
/// exits 1 but still prints its JSON, so the caller reads stdout either way).
async fn run_script(args: Vec<String>, limit: Duration) -> Result<(String, String, bool), GabrielError> {
    let dirs = crate::driver::search_dirs();
    let node = crate::driver::find_binary("node", &dirs).ok_or(GabrielError::NoNode)?;
    let script = script()?;
    let mut cmd = crate::quiet::hidden(Command::new(node));
    cmd.arg(script)
        .args(args)
        .current_dir(crate::engine::kun_dir())
        .env("PATH", crate::driver::run_path(&dirs))
        .env("NO_COLOR", "1")
        .stdin(Stdio::null())
        .kill_on_drop(true);
    let out = tokio::time::timeout(limit, cmd.output())
        .await
        .map_err(|_| GabrielError::Timeout(limit.as_secs()))?
        .map_err(|e| GabrielError::Spawn(e.to_string()))?;
    Ok((String::from_utf8_lossy(&out.stdout).into_owned(), String::from_utf8_lossy(&out.stderr).into_owned(), out.status.success()))
}

/// A readable reason when the script printed nothing parseable.
fn detail(stdout: &str, stderr: &str) -> String {
    let text = if stderr.trim().is_empty() { stdout } else { stderr };
    let t = text.trim();
    let skip = t.chars().count().saturating_sub(MAX_DETAIL);
    t.chars().skip(skip).collect()
}

/// A parse error after a failed run says what the script printed instead.
fn explain<T>(parsed: Result<T, GabrielError>, stdout: &str, stderr: &str, ok: bool) -> Result<T, GabrielError> {
    match parsed {
        Err(GabrielError::Parse(_)) if !ok => Err(GabrielError::Failed(detail(stdout, stderr))),
        other => other,
    }
}

/// `gabriel_plan` — a dry run of kun's planner: nothing is opened. The preview is saved so Accept opens
/// exactly what was shown.
#[tauri::command]
async fn gabriel_plan(ask: String, repo: Option<String>) -> Result<PlanPreview, GabrielError> {
    let ask = clean_ask(&ask)?;
    let repo = repo.map(|r| r.trim().to_owned()).filter(|r| !r.is_empty());
    if repo.as_deref().is_some_and(|r| !valid_repo(r)) {
        return Err(GabrielError::BadRepo);
    }
    let (stdout, stderr, ok) = run_script(plan_args(&ask, repo.as_deref(), true, None), PLAN_TIMEOUT).await?;
    let Parsed { mut preview, raw } = explain(parse_preview(&stdout), &stdout, &stderr, ok)?;
    // The answer is for this ask and repo, whatever the script echoed back.
    preview.ask.clone_from(&ask);
    preview.repo.clone_from(&repo);
    if let Some(raw) = raw.filter(|_| preview.errors.is_empty()) {
        let dir = plans_dir()?;
        preview.id = tauri::async_runtime::spawn_blocking({
            let (ask, repo) = (ask.clone(), repo.clone());
            move || save_plan(&dir, &ask, repo.as_deref(), raw)
        })
        .await
        .map_err(|e| GabrielError::Spawn(e.to_string()))??;
    } else if preview.errors.is_empty() {
        preview.errors.push("the planner returned no steps to open".into());
    }
    Ok(preview)
}

/// `gabriel_open` — Accept: opens the issues for the saved preview, once.
#[tauri::command]
async fn gabriel_open(id: String) -> Result<PlanOpened, GabrielError> {
    if !valid_plan_id(&id) {
        return Err(GabrielError::BadId);
    }
    let dir = plans_dir()?;
    let saved = {
        let (dir, id) = (dir.clone(), id.clone());
        tauri::async_runtime::spawn_blocking(move || load_plan(&dir, &id)).await.map_err(|e| GabrielError::Spawn(e.to_string()))??
    };
    let steps_file = dir.join(format!("{id}.steps.json"));
    let bytes = serde_json::to_vec(&saved.raw).map_err(|e| GabrielError::Parse(e.to_string()))?;
    write_atomic(&steps_file, &bytes)?;
    let run = run_script(plan_args(&saved.ask, saved.repo.as_deref(), false, Some(&steps_file)), OPEN_TIMEOUT).await;
    let _ = fs::remove_file(&steps_file);
    let (stdout, stderr, ok) = run?;
    let opened = explain(parse_opened(&stdout), &stdout, &stderr, ok)?;
    // Opened: the preview cannot be accepted a second time.
    let _ = fs::remove_file(dir.join(format!("{id}.json")));
    Ok(opened)
}

/// `gabriel_status` — how far a plan's child issues have got.
#[tauri::command]
async fn gabriel_status(parent: String) -> Result<PlanStatus, GabrielError> {
    let parent = parent.trim().to_owned();
    if !valid_parent(&parent) {
        return Err(GabrielError::BadParent);
    }
    let (stdout, stderr, ok) = run_script(status_args(&parent), STATUS_TIMEOUT).await?;
    explain(parse_status(&stdout), &stdout, &stderr, ok)
}

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("gabriel").invoke_handler(tauri::generate_handler![gabriel_plan, gabriel_open, gabriel_status]).build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
