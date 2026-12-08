//! support — the Support place's state and its few hands.
//!
//! Reads what kun's support loop writes (all under ~/.claude/state): `support/cases.json`, `support/bench.json`, `support/kb-today.json` and the run
//! truth of each `support:<job>` in `runs/`. A missing or broken file is an empty answer, never a panic: the loop may not have run yet.
//!
//! The commands that act run `node <kun>/scripts/support/<script>.mjs …` (or `job-run.sh`) with no shell, every argument one vector
//! entry, every name checked against a fixed list or a strict pattern first. The app never sends a `WhatsApp` message
//! itself: [`send`] asks the loop to preview a reply, records a person's yes to its exact text, and a minute timer lets the loop's
//! `outgoing` send one approved reply once the Mac is free; the same module runs the fixes the loop proposes. Drafts are read (and opened in the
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

#[path = "reader.rs"]
pub mod reader;

#[path = "send.rs"]
pub mod send;

use reader::{Gates, Groups, Health};
use send::{Approval, FixApplied, FixDry, FixView, SendMeta, SendPreview};

/// The stages of a case, in the order they run.
pub const STAGES: [&str; 9] = ["ingest", "triage", "diagnose", "draft", "fix", "review", "send", "kb", "done"];
/// The lanes a stage can run on (and be pinned to).
pub const LANES: [&str; 8] = ["script", "server", "open", "hermes", "free", "haiku", "claude", "human"];
/// The support jobs ("support:<job>" in the run ledger).
pub const JOBS: [&str; 6] = ["ingest", "sla", "promote", "digest", "ledger", "bench"];

/// Who may close a case (`loop.mjs close <id> <by>`).
pub const CLOSERS: [&str; 3] = ["ali", "ali+agent", "abdout"];
/// Abdout's quality marks (`loop.mjs mark <id> <mark>`).
pub const MARKS: [&str; 2] = ["up", "down"];

const LOOP: &str = "loop.mjs";
const KB: &str = "kb.mjs";
const STATUS_TIMEOUT: Duration = Duration::from_secs(20);
const ACT_TIMEOUT: Duration = Duration::from_mins(1);
const RUN_TIMEOUT: Duration = Duration::from_mins(10);
/// The biggest draft the app reads, in bytes.
const MAX_DRAFT_BYTES: u64 = 64 * 1024;
/// The longest closing note, in characters.
const MAX_NOTE: usize = 500;
/// The biggest guide index the app reads, in bytes.
const MAX_INDEX_BYTES: u64 = 8 * 1024 * 1024;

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
    /// Who closed the case: one of [`CLOSERS`]; anything else reads as not closed.
    pub closed_by: Option<String>,
    /// Abdout's quality mark: `up` or `down`; anything else reads as unmarked.
    pub quality: Option<String>,
    /// The door the case came through: `report`, `chatbot` or `whatsapp` (missing on old rows).
    pub door: Option<String>,
    /// Who sent it, e.g. `teacher`, `parent`, `admin` (missing when unknown).
    pub sender_role: Option<String>,
    /// The inbox the case landed in (missing when unknown).
    pub inbox_id: Option<String>,
    /// How many images, videos, voice notes and files came with it (missing when the loop wrote no counts).
    pub media: Option<Media>,
    /// When the Mac finished reading that media (missing until it has).
    pub read_at: Option<String>,
    /// The privacy scrub held the reading back (optional in the file).
    pub read_blocked: bool,
    /// What the classifier decided: `guide`, `change` or `both` (missing until it has; anything else reads as missing).
    pub kind: Option<String>,
    /// The privacy scrub held the English formula back (optional in the file).
    pub formula_blocked: bool,
    /// The Gabriel plan opened for the case (missing until there is one).
    pub plan_id: Option<String>,
}

/// What came with a case, counted by kind.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
pub struct Media {
    pub image: u32,
    pub video: u32,
    pub audio: u32,
    pub file: u32,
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
    /// What the loop wrote about reading (`health.json`); unknown parts are empty.
    pub health: Health,
    /// Whether reading the school groups works, as one word, and the setting.
    pub groups: Groups,
    /// Each case's send state from `cases-meta.json`: approved replies waiting for the Mac, sends that ended unknown.
    pub sends: Vec<SendMeta>,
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

/// `{image, video, audio, file}` counts; anything but an object is no media, a wrong-typed count is zero.
fn media_of(v: &Value, key: &str) -> Option<Media> {
    let m = v.get(key).filter(|m| m.is_object())?;
    let n = |k: &str| m.get(k).and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok()).unwrap_or(0);
    Some(Media { image: n("image"), video: n("video"), audio: n("audio"), file: n("file") })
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
            closed_by: opt_text(c, "closedBy").filter(|s| CLOSERS.contains(&s.as_str())),
            quality: opt_text(c, "quality").filter(|s| MARKS.contains(&s.as_str())),
            door: opt_text(c, "door"),
            sender_role: opt_text(c, "senderRole"),
            inbox_id: opt_text(c, "inboxId"),
            media: media_of(c, "media"),
            read_at: opt_text(c, "readAt"),
            read_blocked: c.get("readBlocked").and_then(Value::as_bool).unwrap_or(false),
            kind: opt_text(c, "kind").filter(|k| ["guide", "change", "both"].contains(&k.as_str())),
            formula_blocked: c.get("formulaBlocked").and_then(Value::as_bool).unwrap_or(false),
            plan_id: opt_text(c, "planId"),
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

/// Everything the place shows, from `<claude>/state`, with reading switched off. Never fails.
#[must_use]
pub fn read_state(claude: &Path) -> SupportState {
    read_state_with(claude, &Gates::default(), reader::now_secs())
}

/// Like [`read_state`], with the setting and the computer's ability to read, at `now` (seconds since the epoch).
#[must_use]
pub fn read_state_with(claude: &Path, gates: &Gates, now: u64) -> SupportState {
    let read = |p: PathBuf| fs::read_to_string(p).ok();
    let dir = claude.join("state/support");
    let health = reader::read_health(claude);
    SupportState {
        groups: reader::groups_of(&health, gates, now),
        sends: send::read_sends(claude),
        health,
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
// Trial: the scorecard the loop computes
// ---------------------------------------------------------------------------------------------

/// What the replies took before the trial.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Baseline {
    pub median_first_reply_min: Option<f64>,
    pub p90_first_reply_min: Option<f64>,
}

/// One week of the trial.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Week {
    /// The Monday, `YYYY-MM-DD`.
    pub week: String,
    pub cases: u32,
    pub closed_ali: u32,
    pub closed_ali_agent: u32,
    pub escalated: u32,
    pub open: u32,
    pub median_first_reply_min: Option<f64>,
    pub p90_first_reply_min: Option<f64>,
    pub median_close_min: Option<f64>,
    pub quality_up: u32,
    pub quality_down: u32,
    pub privacy_blocks: u32,
}

/// The gate the trial must pass: four thresholds and why it does not.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Gate {
    pub closed_share: Option<f64>,
    pub quality_share: Option<f64>,
    pub privacy_incidents: u32,
    pub median_first_reply_min: Option<f64>,
    pub pass: bool,
    pub reasons: Vec<String>,
}

/// `scorecard.json`; `gate` is empty until the loop has computed one.
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct Scorecard {
    pub updated: Option<String>,
    pub baseline: Baseline,
    pub weeks: Vec<Week>,
    pub gate: Option<Gate>,
}

fn count(v: &Value, key: &str) -> u32 {
    v.get(key).and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok()).unwrap_or(0)
}

fn num(v: &Value, key: &str) -> Option<f64> {
    v.get(key).and_then(Value::as_f64).filter(|n| n.is_finite())
}

/// `scorecard.json`: a missing, broken or odd file is an empty scorecard, a wrong-typed field is zero or empty.
#[must_use]
pub fn parse_scorecard(text: &str) -> Scorecard {
    let Some(root) = parse_json(text) else { return Scorecard::default() };
    let base = root.get("baseline").filter(|b| b.is_object());
    let weeks = root
        .get("weeks")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|w| w.is_object())
        .map(|w| Week {
            week: text_of(w, "week"),
            cases: count(w, "cases"),
            closed_ali: count(w, "closedAli"),
            closed_ali_agent: count(w, "closedAliAgent"),
            escalated: count(w, "escalated"),
            open: count(w, "open"),
            median_first_reply_min: num(w, "medianFirstReplyMin"),
            p90_first_reply_min: num(w, "p90FirstReplyMin"),
            median_close_min: num(w, "medianCloseMin"),
            quality_up: count(w, "qualityUp"),
            quality_down: count(w, "qualityDown"),
            privacy_blocks: count(w, "privacyBlocks"),
        })
        .filter(|w| !w.week.is_empty())
        .collect();
    let gate = root.get("gate").filter(|g| g.is_object()).map(|g| Gate {
        closed_share: num(g, "closedShare"),
        quality_share: num(g, "qualityShare"),
        privacy_incidents: count(g, "privacyIncidents"),
        median_first_reply_min: num(g, "medianFirstReplyMin"),
        pass: g.get("pass").and_then(Value::as_bool).unwrap_or(false),
        reasons: g.get("reasons").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect(),
    });
    Scorecard {
        updated: opt_text(&root, "updated"),
        baseline: Baseline {
            median_first_reply_min: base.and_then(|b| num(b, "medianFirstReplyMin")),
            p90_first_reply_min: base.and_then(|b| num(b, "p90FirstReplyMin")),
        },
        weeks,
        gate,
    }
}

/// The scorecard on disk under `<claude>/state/support`; none yet is empty.
#[must_use]
pub fn read_scorecard(claude: &Path) -> Scorecard {
    fs::read_to_string(claude.join("state/support/scorecard.json")).map(|t| parse_scorecard(&t)).unwrap_or_default()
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

/// `loop.mjs pull` — the cases from GitHub into `cases.json`.
#[must_use]
pub fn pull_args() -> Vec<String> {
    vec!["pull".to_owned()]
}

/// `loop.mjs scorecard`.
#[must_use]
pub fn scorecard_args() -> Vec<String> {
    vec!["scorecard".to_owned()]
}

/// `loop.mjs close <caseId> <ali|ali+agent|abdout> [--note <text>]`.
///
/// # Errors
/// On an id that is not a case id, a closer outside [`CLOSERS`], or a note that is too long or has control characters.
pub fn close_args(case_id: &str, by: &str, note: Option<&str>) -> Result<Vec<String>, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("case id is invalid"));
    }
    if !CLOSERS.contains(&by) {
        return Err(SupportError::Bad(format!("unknown closer `{by}`")));
    }
    let mut args = vec!["close".to_owned(), case_id.to_owned(), by.to_owned()];
    if let Some(n) = note.map(str::trim).filter(|n| !n.is_empty()) {
        if n.chars().count() > MAX_NOTE || n.chars().any(|c| c.is_control() && c != '\n') {
            return Err(bad("the note is too long or has control characters"));
        }
        args.push("--note".to_owned());
        args.push(n.to_owned());
    }
    Ok(args)
}

/// `loop.mjs mark <caseId> <up|down>`.
///
/// # Errors
/// On an id that is not a case id or a mark outside [`MARKS`].
pub fn mark_args(case_id: &str, mark: &str) -> Result<Vec<String>, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("case id is invalid"));
    }
    if !MARKS.contains(&mark) {
        return Err(SupportError::Bad(format!("unknown mark `{mark}`")));
    }
    Ok(vec!["mark".to_owned(), case_id.to_owned(), mark.to_owned()])
}

/// `loop.mjs kbdraft <caseId> --file <path>`; the file must be under `<home>/.cache/support` ([`draft_in`]).
///
/// # Errors
/// On an id that is not a case id or a file outside the support cache.
pub fn kbdraft_args(case_id: &str, file: &Path, home: &Path) -> Result<Vec<String>, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("case id is invalid"));
    }
    let real = draft_in(&file.display().to_string(), home)?;
    Ok(vec!["kbdraft".to_owned(), case_id.to_owned(), "--file".to_owned(), real.display().to_string()])
}

/// The knowledge entry a person writes for a closed case, checked and shaped like the loop's own drafts.
///
/// # Errors
/// On an empty or too long field, a slug that is not plain, or keywords outside 1 to 8 phrases of at most 60 characters.
pub fn kb_input(symptom: &str, keywords: &[String], answer_ar: &str, answer_en: &str, guide_slug: &str) -> Result<Value, SupportError> {
    let (symptom, answer_ar, answer_en) = (symptom.trim(), answer_ar.trim(), answer_en.trim());
    let keywords: Vec<&str> = keywords.iter().map(|k| k.trim()).filter(|k| !k.is_empty()).collect();
    let within = |s: &str, max: usize| !s.is_empty() && s.chars().count() <= max && !s.chars().any(|c| c.is_control() && c != '\n');
    if !within(symptom, 200) {
        return Err(bad("the symptom is empty or longer than 200 characters"));
    }
    if !within(answer_ar, 500) || !within(answer_en, 500) {
        return Err(bad("each answer must be filled and at most 500 characters"));
    }
    if !(1..=8).contains(&keywords.len()) || !keywords.iter().all(|k| within(k, 60)) {
        return Err(bad("give 1 to 8 keywords of at most 60 characters"));
    }
    if !valid_id(guide_slug) {
        return Err(bad("the guide slug is invalid"));
    }
    Ok(serde_json::json!({
        "symptom": symptom,
        "keywords": keywords,
        "answerAr": answer_ar,
        "answerEn": answer_en,
        "guideSlug": guide_slug,
    }))
}

/// Where a case's knowledge input is written: `<home>/.cache/support/kb-input/<caseId>.json` (the folder is made).
///
/// # Errors
/// On an id that is not a case id or a folder that cannot be made.
pub fn kb_input_path(home: &Path, case_id: &str) -> Result<PathBuf, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("case id is invalid"));
    }
    let dir = home.join(".cache/support/kb-input");
    fs::create_dir_all(&dir).map_err(|e| SupportError::Run(format!("could not make the folder: {e}")))?;
    Ok(dir.join(format!("{case_id}.json")))
}

/// A guide a knowledge entry can point at (a row of the hogwarts `support-index.json`).
#[derive(Debug, Clone, Default, PartialEq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
#[serde(rename_all = "camelCase")]
pub struct GuideSlug {
    pub slug: String,
    pub title_en: String,
    pub title_ar: String,
}

/// The guides in `support-index.json` (an array of rows with a `slug`); anything else is no guides.
#[must_use]
pub fn parse_guides(text: &str) -> Vec<GuideSlug> {
    let Ok(Value::Array(rows)) = serde_json::from_str::<Value>(text) else { return Vec::new() };
    let title = |r: &Value, l: &str| r.get("title").and_then(|t| t.get(l)).and_then(Value::as_str).unwrap_or_default().to_owned();
    rows.iter()
        .filter_map(|r| {
            let slug = r.get("slug").and_then(Value::as_str)?;
            valid_id(slug).then(|| GuideSlug { slug: slug.to_owned(), title_en: title(r, "en"), title_ar: title(r, "ar") })
        })
        .collect()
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

/// The biggest reading or formula the app shows, in bytes.
const MAX_READING_BYTES: u64 = 256 * 1024;

/// A per-case Markdown file: `<home>/.cache/support/<school>/<dir>/<caseId>.md`. The case id and its school come from
/// `cases.json` and must be plain names (no separators, no `..`), so nothing can point outside the cache.
///
/// # Errors
/// On an id or school that is not a plain name, a symlink out of the cache, or a file that is too big.
/// A case with no file (or an unknown case) is `Ok(None)`.
fn case_markdown_in(dir: &str, case_id: &str, claude: &Path, home: &Path) -> Result<Option<String>, SupportError> {
    if !valid_id(case_id) {
        return Err(bad("not a valid case id"));
    }
    let Some(text) = fs::read_to_string(claude.join("state/support/cases.json")).ok() else { return Ok(None) };
    let Some(case) = parse_cases(&text).cases.into_iter().find(|c| c.id == case_id) else { return Ok(None) };
    if !valid_id(&case.school) {
        return Err(bad("not a valid school name"));
    }
    let file = home.join(".cache/support").join(&case.school).join(dir).join(format!("{case_id}.md"));
    let Ok(real) = file.canonicalize() else { return Ok(None) };
    let root = home.join(".cache/support").canonicalize().map_err(|_| bad("there is nothing under ~/.cache/support on this computer"))?;
    if !real.starts_with(&root) {
        return Err(bad("the file must be under ~/.cache/support"));
    }
    let meta = fs::metadata(&real).map_err(|_| bad("the file was not found"))?;
    if !meta.is_file() {
        return Ok(None);
    }
    if meta.len() > MAX_READING_BYTES {
        return Err(bad("the file is too big to show"));
    }
    fs::read_to_string(real).map(Some).map_err(|e| SupportError::Run(format!("could not read the file: {e}")))
}

/// The reading of a case: `<home>/.cache/support/<school>/readings/<caseId>.md`.
///
/// # Errors
/// See [`case_markdown_in`].
pub fn reading_in(case_id: &str, claude: &Path, home: &Path) -> Result<Option<String>, SupportError> {
    case_markdown_in("readings", case_id, claude, home)
}

/// The English formula the classifier wrote for a case: `<home>/.cache/support/<school>/prompts/<caseId>.md`.
///
/// # Errors
/// See [`case_markdown_in`].
pub fn formula_in(case_id: &str, claude: &Path, home: &Path) -> Result<Option<String>, SupportError> {
    case_markdown_in("prompts", case_id, claude, home)
}

/// Only an issue or page on the databayt GitHub opens from here.
#[must_use]
pub fn valid_issue_url(url: &str) -> bool {
    url.starts_with("https://github.com/databayt/") && url.len() <= 200 && !url.chars().any(|c| c.is_control() || c == ' ')
}

// ---------------------------------------------------------------------------------------------
// Running: no shell, GUI-safe PATH, killed with the app
// ---------------------------------------------------------------------------------------------

struct Done {
    ok: bool,
    stdout: String,
    stderr: String,
}

async fn exec(program: PathBuf, args: Vec<String>, timeout: Duration, home: &Path) -> Result<Done, SupportError> {
    let dirs = crate::driver::search_dirs();
    let (program, lead) = crate::driver::command_for_in(&program, &dirs);
    let mut cmd = crate::quiet::hidden(Command::new(program));
    cmd.args(lead)
        .args(args)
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
    Ok(Done {
        ok: out.status.success(),
        stdout: String::from_utf8_lossy(&out.stdout).trim().to_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).trim().to_owned(),
    })
}

/// The last line of a failed run that says what went wrong (stderr first).
fn failure_line(d: &Done) -> String {
    d.stderr.lines().rev().chain(d.stdout.lines().rev()).find(|l| !l.trim().is_empty()).unwrap_or("no output").trim().to_owned()
}

async fn spawn(program: PathBuf, args: Vec<String>, timeout: Duration, home: &Path) -> Result<String, SupportError> {
    let d = exec(program, args, timeout, home).await?;
    if d.ok { Ok(d.stdout) } else { Err(SupportError::Run(failure_line(&d))) }
}

/// The last line of `text` that is a JSON object (the trial commands print one result line).
#[must_use]
pub fn last_json_line(text: &str) -> Option<String> {
    text.lines().rev().map(str::trim).find(|l| l.starts_with('{') && parse_json(l).is_some()).map(str::to_owned)
}

/// Runs a trial command: its one JSON result line comes back even when the exit code is not zero (`{ok:false}` is an answer,
/// not a crash); with no such line a failure is the usual error.
async fn spawn_result(program: PathBuf, args: Vec<String>, timeout: Duration, home: &Path) -> Result<String, SupportError> {
    let d = exec(program, args, timeout, home).await?;
    if let Some(line) = last_json_line(&d.stdout) {
        return Ok(line);
    }
    if d.ok { Ok(d.stdout) } else { Err(SupportError::Run(failure_line(&d))) }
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

/// Like [`run_node`], for the trial commands that answer with one JSON line.
async fn run_node_result(name: &str, args: Vec<String>, timeout: Duration) -> Result<String, SupportError> {
    let (kun, home) = env_dirs()?;
    let file = script(&kun, &home, name)?;
    let mut full = vec![file];
    full.extend(args);
    spawn_result(node()?, full, timeout, &home).await
}

/// `support_state` — the cases, the bench, today's knowledge and each job's last run.
#[tauri::command(async)]
fn support_state() -> SupportState {
    dirs::home_dir().map(|h| read_state_with(&h.join(".claude"), &reader::gates_now(), reader::now_secs())).unwrap_or_default()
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

/// The job through `job-run.sh`, so the run ledger records it (what "Run now" and the timer both run).
async fn run_ledger(job: &str) -> Result<String, SupportError> {
    let (name, sub) = job_args(job)?;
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
    crate::brain::providers::open_url(&url).map_err(SupportError::Run)
}

fn home() -> Result<PathBuf, SupportError> {
    dirs::home_dir().ok_or_else(|| SupportError::Run("could not find the home folder".to_owned()))
}

/// `support_pull` — the cases from GitHub into `cases.json` (works without `WhatsApp`).
#[tauri::command]
async fn support_pull() -> Result<String, SupportError> {
    run_node(LOOP, pull_args(), RUN_TIMEOUT).await
}

/// `support_close` — records who closed a case; resolves with the loop's one JSON line (`ok`, `posted`).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_close(case_id: String, by: String, note: Option<String>) -> Result<String, SupportError> {
    run_node_result(LOOP, close_args(&case_id, &by, note.as_deref())?, ACT_TIMEOUT).await
}

/// `support_mark` — Abdout's quality mark on a closed case.
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_mark(case_id: String, mark: String) -> Result<String, SupportError> {
    run_node_result(LOOP, mark_args(&case_id, &mark)?, ACT_TIMEOUT).await
}

/// `support_kb_draft` — writes the entry under `~/.cache/support/kb-input` and has the loop scrub it into a draft (never the DB).
#[tauri::command]
#[allow(clippy::needless_pass_by_value)]
async fn support_kb_draft(case_id: String, symptom: String, keywords: Vec<String>, answer_ar: String, answer_en: String, guide_slug: String) -> Result<String, SupportError> {
    let entry = kb_input(&symptom, &keywords, &answer_ar, &answer_en, &guide_slug)?;
    let home = home()?;
    let path = kb_input_path(&home, &case_id)?;
    let body = serde_json::to_string_pretty(&entry).map_err(|e| SupportError::Run(e.to_string()))?;
    fs::write(&path, body).map_err(|e| SupportError::Run(format!("could not write the entry: {e}")))?;
    let args = kbdraft_args(&case_id, &path, &home)?;
    run_node_result(LOOP, args, ACT_TIMEOUT).await
}

/// `support_guides` — the guide slugs a knowledge entry can point at (none when hogwarts is not on this computer).
#[tauri::command(async)]
fn support_guides() -> Vec<GuideSlug> {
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

/// One `WhatsApp` chat on this computer, for the composer's + → `WhatsApp` picker.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "support/types.ts")]
pub struct WaChat {
    /// The chat's row id in `WhatsApp`'s `ChatStorage.sqlite` (`Z_PK`), what `wa-read.sh` takes.
    #[ts(type = "number")]
    pub id: i64,
    pub name: String,
    pub group: bool,
}

/// `sqlite3` rows `id\x1fname\x1fsessionType` → chats; rows without an id or a name are skipped.
#[must_use]
pub fn parse_wa_chats(out: &str) -> Vec<WaChat> {
    out.lines()
        .filter_map(|line| {
            let mut parts = line.split('\u{1f}');
            let id = parts.next()?.trim().parse().ok()?;
            let name = parts.next()?.trim().to_owned();
            let group = parts.next().is_some_and(|k| k.trim() == "1");
            (!name.is_empty()).then_some(WaChat { id, name, group })
        })
        .collect()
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

#[must_use]
pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("support")
        .invoke_handler(tauri::generate_handler![
            support_state, support_status, support_pin, support_send, support_kb_retire, support_run, support_draft, support_reading, support_formula, support_edit,
            support_open_issue, support_pull, support_close, support_mark, support_kb_draft, support_guides, support_scorecard,
            support_scorecard_compute, support_wa_chats, support_groups_set, support_open_access, support_send_preview, support_send_approve,
            support_send_cancel, support_send_clear, support_fix_proposal, support_fix_dry, support_fix_apply
        ])
        .setup(|_app, _api| {
            tauri::async_runtime::spawn(reader::background());
            tauri::async_runtime::spawn(reader::outgoing_background());
            Ok(())
        })
        .build()
}

#[cfg(test)]
#[path = "rust_test.rs"]
mod tests;
